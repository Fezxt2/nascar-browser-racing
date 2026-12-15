// Dynamic render resolution only; never changes vehicle physics or track geometry.
export function updateSeattleQuality(s,frameMs){
 if(!Number.isFinite(frameMs)||frameMs<=0||frameMs>250)return false;
 s.avg=s.avg===0?frameMs:s.avg*.92+frameMs*.08;
 s.elapsed+=frameMs;
 if(s.elapsed<1500)return false;
 s.elapsed=0;
 const old=s.scale;
 if(s.avg>29){s.scale=Math.max(.6,Math.round((s.scale-.1)*100)/100);s.good=0}
 else if(s.avg<19){if(++s.good>=4){s.scale=Math.min(1,Math.round((s.scale+.05)*100)/100);s.good=0}}
 else s.good=0;
 return old!==s.scale;
}
