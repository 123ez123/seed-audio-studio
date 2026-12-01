"""构建只包含分发白名单的安装包，并验证压缩包内每个安装文件。"""
from pathlib import Path
from hashlib import sha256
import json, sys, zipfile
root=Path(__file__).resolve().parents[1]
out=Path(sys.argv[1]);out.mkdir(parents=True,exist_ok=True)
base=sorted(p for p in (root/'app').rglob('*') if p.is_file() and not any(s.startswith('.') for s in p.relative_to(root).parts))
common=base+[root/'Seed Audio Studio.lua']
def digest(data): return sha256(data).hexdigest()
manifest={p.relative_to(root).as_posix():digest(p.read_bytes()) for p in common}
(root/'checksums.sha256').write_text(''.join(h+'  '+f+'\n' for f,h in manifest.items()))
for platform,installer in [('macOS','Install-Mac.command'),('Windows','Install-Windows.cmd')]:
    version=json.loads((root/'package.json').read_text())['version']
    name='Seed-Audio-Studio-'+version+'-'+platform
    archive=out/(name+'.zip')
    with zipfile.ZipFile(archive,'w',zipfile.ZIP_DEFLATED) as z:
        for file in common+[root/'checksums.sha256',root/installer,root/'使用说明.txt',root/'README.md',root/'LICENSE',root/'THIRD_PARTY_NOTICES.md',root/'docs/interface.md',root/'docs/workspace.png']:
            z.write(file,name+'/'+file.relative_to(root).as_posix())
    with zipfile.ZipFile(archive) as z:
        assert z.testzip() is None
        for f,h in manifest.items(): assert digest(z.read(name+'/'+f))==h
        if platform=='macOS': assert (z.getinfo(name+'/'+installer).external_attr>>16)&0o111
    print(platform,archive.stat().st_size,digest(archive.read_bytes()))
