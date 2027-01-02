// Check the actual archive, including its runtime, outside the build tree.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtemp,open,readFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {checksum} from '../tools/release-runtime.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const {version}=JSON.parse(await readFile(join(root,'src-tauri','tauri.conf.json'),'utf8'));
const host={linux:'linux',win32:'windows',darwin:'macos'}[process.platform];
const target=process.argv[2]||host+'-x64';
assert.ok(['linux-x64','windows-x64','macos-x64'].includes(target),'Unknown release target');
const os=target.split('-')[0],win=os==='windows',mac=os==='macos';
const name='MoonDraw-v'+version+'-'+target+(os==='linux'?'.tar.xz':'.zip');
const archive=resolve(root,process.argv[3]||'dist/releases',name);
assert.equal(await readFile(archive+'.sha256','utf8'),await checksum(archive)+'  '+name+'\n','Archive checksum mismatch');

async function checkBinary(path,gui=false){
  const file=await open(path);
  try{
    const {buffer}=await file.read(Buffer.alloc(4096),0,4096,0);
    if(win){
      assert.equal(buffer.toString('ascii',0,2),'MZ');
      const pe=buffer.readUInt32LE(0x3c);
      assert.equal(buffer.readUInt32LE(pe),0x4550,'PE signature');
      assert.equal(buffer.readUInt16LE(pe+4),0x8664,'Windows x64');
      if(gui)assert.equal(buffer.readUInt16LE(pe+24+68),2,'Windows GUI subsystem');
    }else if(mac){
      assert.equal(buffer.readUInt32LE(0),0xfeedfacf,'64-bit Mach-O');
      assert.equal(buffer.readUInt32LE(4),0x1000007,'Intel Mac');
    }else{
      assert.equal(buffer.readUInt32BE(0),0x7f454c46,'ELF signature');
      assert.equal(buffer.readUInt16LE(18),62,'Linux x64');
    }
  }finally{await file.close()}
}

const dir=await mkdtemp(join(tmpdir(),'MoonDraw release-'));
try{
  const run=(bin,args,env=process.env)=>execFileSync(bin,args,{cwd:dir,stdio:'inherit',env});
  if(mac&&host==='macos')run('ditto',['-x','-k',archive,dir]);
  else if((win||mac)&&host!=='windows')run('unzip',['-q',archive]);
  else run(host==='windows'?join(process.env.SystemRoot,'System32','tar.exe'):'tar',['-xf',archive]);
  const folder=join(dir,mac?'MoonDraw.app':'MoonDraw');
  const binaries=mac?join(folder,'Contents','MacOS'):folder;
  const resources=mac?join(folder,'Contents','Resources'):join(folder,'resources');
  const node=join(mac?binaries:resources,win?'node.exe':'node');
  const app=join(binaries,win?'MoonDraw.exe':'MoonDraw');
  const notices=join(resources,'NATIVE-NOTICES.txt');
  const allowed=new Set([node,app,join(resources,'NODE-LICENSE.txt'),join(resources,'package.json'),notices]);
  await checkBinary(app,true);
  await checkBinary(node);
  if(win){
    // A build runner already has the Visual C++ runtime installed. Check the
    // DLL names in the portable executable as well as launching it on the runner.
    const binary=(await readFile(app)).toString('latin1');
    const runtime=binary.match(/(?:vcruntime|msvcp)14\d(?:_\d+)?\.dll(?=\0)/i);
    assert.ok(!runtime,'Unexpected Visual C++ dependency in MoonDraw.exe: '+runtime?.[0]);
    if(/WebView2Loader\.dll\0/i.test(binary)){
      const loader=join(folder,'WebView2Loader.dll');
      allowed.add(loader);
      await checkBinary(loader);
    }
  }
  if(mac){
    const plist=join(folder,'Contents','Info.plist');
    allowed.add(plist);
    allowed.add(join(folder,'Contents','_CodeSignature','CodeResources'));
    allowed.add(join(resources,'MoonDraw.icns'));
    assert.equal(await checksum(join(resources,'MoonDraw.icns')),await checksum(join(root,'src-tauri','icons','icon.icns')));
    assert.ok((await readFile(plist,'utf8')).includes('<key>CFBundleShortVersionString</key><string>'+version+'</string>'));
    if(host==='macos'){
      run('plutil',['-lint',plist]);
      run('codesign',['--verify','--deep','--strict',folder]);
    }
  }else{
    allowed.add(join(folder,'README.txt'));
    assert.equal(await checksum(join(folder,'README.txt')),await checksum(join(root,'docs','desktop-start.txt')));
  }
  for(const file of ['MoonDraw.html','desktop.mjs','desktop-save.mjs','providers.mjs','server.mjs',
    'src/provider-options.js','src/svg.js','examples/Starling.svg','examples/Cracked-window.svg']){
    const staged=join(resources,file);
    allowed.add(staged);
    assert.equal(await checksum(staged),await checksum(join(root,file)),file+' differs from the source tree');
  }
  assert.deepEqual(JSON.parse(await readFile(join(resources,'package.json'),'utf8')),{private:true,type:'module'});
  const credits=await readFile(notices,'utf8');
  for(const dependency of ['tauri','wry','rfd'])assert.ok(credits.includes('https://crates.io/crates/'+dependency+'/'));
  assert.ok((await readFile(join(resources,'NODE-LICENSE.txt'),'utf8')).length>1000);
  for(const entry of await readdir(folder,{recursive:true,withFileTypes:true})){
    if(entry.isDirectory())continue;
    const path=join(entry.parentPath,entry.name);
    assert.ok(entry.isFile()&&allowed.delete(path),'Unexpected release entry: '+path);
  }
  assert.deepEqual([...allowed],[],'Missing release files');
  console.log(name+' passed archive, runtime and architecture checks.');
  if(host===os){
    run(node,['--test',join(root,'tests','test-desktop.mjs')],{...process.env,MOONDRAW_TEST_RESOURCES:resources});
  }else{
    console.log('Cross-build only. Run the packaged server tests on '+os+' to verify it natively.');
  }
}finally{
  await rm(dir,{recursive:true,force:true,maxRetries:3});
}
