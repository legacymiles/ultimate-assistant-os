# One file per proof with its pictures inside, so it opens anywhere: python bundle.py -> share/
import re,base64,subprocess,glob,os
c={}
def uri(n):
    if n not in c: c[n]='data:image/jpeg;base64,'+base64.b64encode(subprocess.run(['ffmpeg','-v','error','-i',f'img/{n}.jpg','-vf',"scale='min(900,iw)':-2",'-q:v','6','-f','mjpeg','-'],capture_output=True,check=True).stdout).decode()
    return c[n]
os.makedirs('share',exist_ok=True); kit=open('screens/kit.js',encoding='utf8').read().replace('</script>','<\\/script>')
for f in('email','creator'):
    s=open(f'screens/{f}.html',encoding='utf8').read()
    used=[n for n in(os.path.basename(x)[:-4] for x in glob.glob('img/*.jpg')) if n in s]
    pics='const PIC={'+','.join(f'"{n}":"{uri(n)}"' for n in used)+'};'
    s=s.replace('<script src="kit.js"></script>',f'<script>{pics}</script><script>{kit}</script>')
    s=re.sub(r'\.\./img/\$\{([^}]+)\}\.jpg',r'${PIC[\1]}',s)
    s=re.sub(r'src="\.\./img/([\w-]+)\.jpg"',lambda m:f'src="{uri(m[1])}"',s)
    assert '../img' not in s,f
    open(f'share/{f}.html','w',encoding='utf8').write(s); print(f,len(s)//1024,'KB')
