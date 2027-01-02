// Collect notices from the registry packages Cargo resolved for this target.
// Include the exact source link even when a crate ships no separate license file.
import {execFileSync} from 'node:child_process'
import {readdir,readFile,writeFile} from 'node:fs/promises'
import {dirname,join} from 'node:path'

export async function nativeNotices(desktop,target,destination) {
  const metadata=JSON.parse(execFileSync('cargo',['metadata','--format-version','1','--locked','--filter-platform',target],
    {cwd:desktop,encoding:'utf8',maxBuffer:32*1024*1024}))
  const nodes=new Map(metadata.resolve.nodes.map(node=>[node.id,node]))
  const dependencies=new Set([metadata.resolve.root])
  for (const id of dependencies) for (const dep of nodes.get(id).deps) {
    if (dep.dep_kinds.some(k=>k.kind===null)) dependencies.add(dep.pkg)
  }
  const sections=['MoonDraw desktop dependencies\nSource code and notices for '+target]
  const texts=new Map()
  for (const pkg of metadata.packages) {
    if (!dependencies.has(pkg.id) || !pkg.source?.startsWith('registry+')) continue
    const folder=dirname(pkg.manifest_path)
    const name=pkg.name+' '+pkg.version
    const files=(await readdir(folder,{withFileTypes:true}))
      .filter(f=>f.isFile() && /^(?:license|copying|copyright|notice)(?:[._-]|$)/i.test(f.name))
      .map(f=>f.name).sort()
    sections.push([name,pkg.license,'https://crates.io/crates/'+pkg.name+'/'+pkg.version,
      ...(!files.length?pkg.authors:[])].join('\n'))
    for (const file of files) {
      const text=(await readFile(join(folder,file),'utf8')).trim()
      if (!texts.has(text)) texts.set(text,[])
      texts.get(text).push(name+' ('+file+')')
    }
  }
  for (const [text,packages] of texts) sections.push(packages.join('\n')+'\n\n'+text)
  await writeFile(destination,sections.join('\n\n----------------------------------------\n\n')+'\n')
}
