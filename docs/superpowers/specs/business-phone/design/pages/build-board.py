# python build-board.py : page-board.html, one self-contained file. Every screen, clickable, laptop and phone.
import json,re,base64,io,os
from PIL import Image
os.chdir(os.path.dirname(os.path.abspath(__file__)))
S=json.load(open('screens.json',encoding='utf8'))['screens']; S=[s for s in S if os.path.exists(s['file'])]
rd=lambda p:open(p,encoding='utf8').read()
def pic(p,w,ratio,q=62):
    im=Image.open(p).convert('RGB')
    if ratio: im=im.crop((0,0,im.width,min(im.height,int(im.width*ratio))))
    im.thumbnail((w,9999)); b=io.BytesIO(); im.save(b,'JPEG',quality=q); return 'data:image/jpeg;base64,'+base64.b64encode(b.getvalue()).decode()
files={}
imgs={f:pic(f,1300,None,76) for f in os.listdir('.') if f.endswith('.jpg')}
def js(t):
    t=re.sub(r'\b(?:window\.)?location\.href\s*=\s*([^;}\n]+)',r'window.LLgo(\1)',t)
    t=t.replace('</script','<\\/script'); return t.replace('location.search','window.LLq').replace('location.hash','window.LLh')
for s in S:
    h=rd(s['file'])
    for f in re.findall(r'<script src="([^"]+)"',h):
        if f not in files: files[f]=js(rd(f))
    h=re.sub(r'(<script>)(.*?)(</script>)',lambda m:m[1]+js(m[2])+m[3],h,flags=re.S)
    s['html']=h; s['l']=pic(f"shots/{s['id']}-1440.png",560,.64); s['p']=pic(f"shots/{s['id']}-390.png",200,1.9)
files['ui.css']=rd('ui.css')
data=json.dumps({'s':S,'f':files,'i':imgs},ensure_ascii=False).replace('</','<\\/')
open('page-board.html','w',encoding='utf8').write(rd('board-shell.html').replace('/*DATA*/',data))
print(len(S),'screens',round(os.path.getsize('page-board.html')/1e6,1),'MB')
