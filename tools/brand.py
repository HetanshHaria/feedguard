"""Makes every logo size from site/assets/logo.svg (needs playwright + Chrome and Pillow)."""
import os; from playwright.sync_api import sync_playwright; from PIL import Image
R=os.path.join(os.path.dirname(__file__),'..'); svg=open(R+'/site/assets/logo.svg').read()
def shot(pg,html,w,h,out,clear=True): pg.set_viewport_size({'width':w,'height':h}); pg.set_content(f'<style>*{{margin:0}}body{{width:{w}px;height:{h}px;overflow:hidden}}svg{{display:block}}</style>{html}'); pg.screenshot(path=out,omit_background=clear)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.environ.get('CHROME','/usr/bin/google-chrome'),args=['--no-sandbox']); pg=b.new_page(); A=R+'/site/assets/'
    shot(pg,svg.replace('<svg','<svg width="1024" height="1024"',1),1024,1024,A+'logo-1024.png')
    sq=svg.replace('rx="112"','rx="0"',1)
    shot(pg,sq.replace('<svg','<svg width="1024" height="1024"',1),1024,1024,A+'icon-square-1024.png',False)
    fg=svg.replace('<rect width="512" height="512" rx="112" fill="#F57F17"/>','',1).replace('viewBox="0 0 512 512"','viewBox="-128 -128 768 768"',1)
    shot(pg,fg.replace('<svg','<svg width="1024" height="1024"',1),1024,1024,A+'icon-foreground-1024.png')
    mark=svg.replace('<svg','<svg width="54" height="54"',1)
    shot(pg,f'<div style="display:flex;align-items:center;gap:10px;height:54px;font:700 27px Segoe UI,Arial;color:#241C0E;background:#fff">{mark}FeedGuard</div>',200,54,A+'email-logo.png',False); b.close()
im=Image.open(A+'logo-1024.png'); sq=Image.open(A+'icon-square-1024.png')
im.resize((64,64),3).save(R+'/site/favicon.png'); sq.resize((180,180),3).save(A+'app-icon-180.png')
for n in (192,512): im.resize((n,n),3).save(A+f'app-icon-{n}.png'); sq.resize((n,n),3).save(A+f'app-icon-maskable-{n}.png')
