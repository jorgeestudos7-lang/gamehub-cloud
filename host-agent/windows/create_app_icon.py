from PIL import Image, ImageDraw
from pathlib import Path
out=Path(__file__).with_name("skyhub.ico"); frames=[]
for size in (16,24,32,48,64,128,256):
 im=Image.new("RGBA",(size,size),(9,16,31,255)); d=ImageDraw.Draw(im); s=size/256
 d.rounded_rectangle((4*s,4*s,252*s,252*s),radius=max(2,int(54*s)),fill=(12,25,49,255),outline=(42,119,220,255),width=max(1,int(5*s)))
 d.ellipse((42*s,103*s,145*s,207*s),fill=(67,166,255,255)); d.ellipse((91*s,67*s,195*s,190*s),fill=(87,190,255,255)); d.ellipse((145*s,104*s,220*s,190*s),fill=(67,166,255,255)); d.rounded_rectangle((54*s,139*s,207*s,203*s),radius=max(2,int(30*s)),fill=(67,166,255,255)); d.polygon([(139*s,91*s),(105*s,151*s),(137*s,151*s),(119*s,195*s),(169*s,128*s),(139*s,128*s)],fill="white"); frames.append(im)
frames[-1].save(out,format="ICO",sizes=[(16,16),(24,24),(32,32),(48,48),(64,64),(128,128),(256,256)])
