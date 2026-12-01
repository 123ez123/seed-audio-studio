"""构建只包含分发白名单的安装包，并验证压缩包内每个安装文件。"""
from pathlib import Path
from hashlib import sha256
import json, sys, zipfile
root=Path(__file__).resolve().parents[1]
out=Path(sys.argv[1]);out.mkdir(parents=True,exist_ok=True)
base=sorted(p for p in (root/'app').rglob('*') if p.is_file() and not any(s.startswith('.') for s in p.relative_to(root).parts))
menus=['Seed Audio Studio.lua','ElevenLabs 电影配音.lua']
common=base+[root/name for name in menus]
def digest(data): return sha256(data).hexdigest()
manifest={p.relative_to(root).as_posix():digest(p.read_bytes()) for p in common}
# 无论打包机使用什么语言和换行格式，两个安装器读取相同的 UTF-8/LF 清单。
(root/'checksums.sha256').write_bytes(''.join(h+'  '+f+'\n' for f,h in manifest.items()).encode('utf-8'))
for platform,installer in [('macOS','Install-Mac.command'),('Windows','Install-Windows.cmd')]:
    version=json.loads((root/'package.json').read_text())['version']
    name='Seed-Audio-Studio-'+version+'-'+platform
    archive=out/(name+'.zip')
    with zipfile.ZipFile(archive,'w',zipfile.ZIP_DEFLATED) as z:
        for file in common+[root/'checksums.sha256',root/installer,root/'使用说明.txt',root/'README.md',root/'LICENSE',root/'THIRD_PARTY_NOTICES.md',root/'docs/interface.md',root/'docs/eleven-film.md',root/'docs/eleven-workspace.png',root/'docs/workspace.png']:
            dest=name+'/'+file.relative_to(root).as_posix()
            if platform=='macOS' and file.name==installer:
                # Windows 文件系统没有 Unix 可执行位，必须在 ZIP 元数据中指定 Mac 安装器可双击运行。
                info=zipfile.ZipInfo.from_file(file,dest)
                info.create_system=3
                info.external_attr=0o100755 << 16
                z.writestr(info,file.read_bytes(),compress_type=zipfile.ZIP_DEFLATED)
            else:
                z.write(file,dest)
    with zipfile.ZipFile(archive) as z:
        assert z.testzip() is None
        for f,h in manifest.items(): assert digest(z.read(name+'/'+f))==h
        if platform=='macOS': assert (z.getinfo(name+'/'+installer).external_attr>>16)&0o111
    print(platform,archive.stat().st_size,digest(archive.read_bytes()))
