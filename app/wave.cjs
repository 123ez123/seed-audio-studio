const fs=require('node:fs');
function inspect(file){
  const fd=fs.openSync(file,'r');
  try{
    const size=fs.fstatSync(fd).size,header=Buffer.alloc(12);
    if(fs.readSync(fd,header,0,12,0)!==12||header.toString('ascii',0,4)!=='RIFF'||header.toString('ascii',8,12)!=='WAVE')throw Error('文件不是可读取的 WAV');
    let channels,rate,bytes,block,payload=0;
    // WAV 有时在音频数据前带有广播或厂商信息，必须逐块查找 fmt 与 data。
    for(let offset=12;offset+8<=size;){
      const b=Buffer.alloc(8);fs.readSync(fd,b,0,8,offset);
      const name=b.toString('ascii',0,4),n=b.readUInt32LE(4);
      if(offset+8+n>size)throw Error('WAV 文件不完整');
      if(name==='fmt '&&n>=16){const f=Buffer.alloc(16);fs.readSync(fd,f,0,16,offset+8);channels=f.readUInt16LE(2);rate=f.readUInt32LE(4);bytes=f.readUInt32LE(8);block=f.readUInt16LE(12);}
      if(name==='data')payload+=n;
      offset+=8+n+(n%2);
    }
    if(!(channels&&rate&&bytes&&block&&payload))throw Error('WAV 缺少有效声音数据');
    return {channels,rate,duration:payload/bytes};
  }finally{fs.closeSync(fd);}
}
function tone(file,hz){
  const rate=48000,n=rate*2,b=Buffer.alloc(44+n*2);
  b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(rate,24);b.writeUInt32LE(rate*2,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n*2,40);
  for(let i=0;i<n;i++)b.writeInt16LE(Math.round(2100*Math.sin(i*hz*2*Math.PI/rate)*Math.min(1,i/960,(n-i)/960)),44+i*2);
  fs.writeFileSync(file,b);
}
module.exports={inspect,tone};
