// Read metadata only. Downloading the manifests here would count our report.
const rows=[];
for(let page=1;;page++){
  const response=await fetch('https://api.github.com/repos/hazlema/moondraw/releases?per_page=100&page='+page,
    {signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw Error('GitHub releases request failed (HTTP '+response.status+').');
  const releases=await response.json();
  for(const {tag_name,published_at,draft,prerelease,assets} of releases){
    if(draft||prerelease)continue;
    const count=name=>assets.find(a=>a.name===name)?.download_count;
    const archive=suffix=>count('MoonDraw-'+tag_name+'-'+suffix)??0;
    rows.push({Release:tag_name,Published:published_at.slice(0,10),Checks:count('moondraw-version.json')??'—',
      Linux:archive('linux-x64.tar.xz'),Windows:archive('windows-x64.zip'),Mac:archive('macos-x64.zip')});
  }
  if(releases.length<100)break;
}
console.table(rows);
console.log('Version file downloads across releases:',rows.reduce((total,r)=>total+(Number(r.Checks)||0),0));
console.log('Checks estimate activity while each release was latest. A dash means no version file.');
console.log('Platform columns count archive downloads. Both metrics can include bots and repeat visitors.');
