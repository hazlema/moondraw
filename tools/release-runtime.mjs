// Release archives always use an official runtime for the selected OS.
// Pin the version and the matching entries from nodejs.org/dist/v24.24.0/SHASUMS256.txt.
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {mkdir,rename,writeFile} from 'node:fs/promises';
import {join} from 'node:path';

const version='24.24.0';
const runtimes={
  linux:['linux-x64','.tar.xz','e18f625c59096773a08eabc889e41a9b44a265478ca3ad36441b66f8216dde17'],
  windows:['win-x64','.zip','97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc'],
  macos:['darwin-x64','.tar.gz','584e8ea7a28ae61bd74d550c23883026b6febf7c0def35588a0ff62128875272']
};

export async function checksum(path){
  const hash=createHash('sha256');
  for await(const chunk of createReadStream(path))hash.update(chunk);
  return hash.digest('hex');
}

export async function releaseRuntime(os,cache,staging,run){
  const [target,suffix,digest]=runtimes[os];
  const dir='node-v'+version+'-'+target,name=dir+suffix;
  const archive=join(cache,name);
  await mkdir(cache,{recursive:true});
  let cached;
  try{cached=await checksum(archive)}catch(error){if(error.code!=='ENOENT')throw error}
  if(cached!==digest){
    console.log('Downloading',name);
    const response=await fetch('https://nodejs.org/dist/v'+version+'/'+name,{signal:AbortSignal.timeout(180000)});
    if(!response.ok)throw Error('Node download failed with HTTP '+response.status);
    const file=join(staging,name);
    await writeFile(file,new Uint8Array(await response.arrayBuffer()));
    if(await checksum(file)!==digest)throw Error('Node checksum mismatch for '+name);
    await rename(file,archive);
  }
  const node=os==='windows'?'node.exe':'bin/node';
  const files=[dir+'/'+node,dir+'/LICENSE'];
  if(os==='windows'&&process.platform!=='win32'){
    run('unzip',['-q',archive,...files],{cwd:staging});
  }else{
    // Windows ships bsdtar, which also handles the official Node zip.
    const tar=process.platform==='win32'?join(process.env.SystemRoot,'System32','tar.exe'):'tar';
    run(tar,['-xf',archive,...files],{cwd:staging});
  }
  return {binary:join(staging,dir,node),license:join(staging,dir,'LICENSE')};
}
