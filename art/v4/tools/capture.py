"""Visual smoke test of the local game preview in a disposable Chrome profile."""
from pathlib import Path
from tempfile import TemporaryDirectory
import os,subprocess
from PIL import Image
root=Path(__file__).resolve().parents[1]
browser=os.environ.get("CHROME_PATH","/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
with TemporaryDirectory(prefix='chrome-',dir=root/'proof') as profile:
    for w,h in [(1624,750),(812,375)]:
        out=root/'proof'/f'demo-{w}x{h}.png'
        args=[browser,'--headless=new','--disable-gpu','--disable-background-networking','--disable-extensions','--disable-component-update','--no-first-run','--no-default-browser-check','--disable-sync','--disable-crash-reporter','--mute-audio','--hide-scrollbars','--force-color-profile=srgb','--force-device-scale-factor=1','--user-data-dir='+profile,f'--window-size={w},{h}','--virtual-time-budget=2000','--screenshot='+str(out),'http://127.0.0.1:8084/?demo=1']
        p=subprocess.run(args,capture_output=True,timeout=30)
        if p.returncode:raise RuntimeError(p.stderr.decode(errors='replace')[-900:])
        assert Image.open(out).size==(w,h)
        print(out.name,out.stat().st_size)
