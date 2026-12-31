#!/usr/bin/env python3
# Generate branded Market listing graphics (spice theme) for Auxora Restaurant OS.
import os
from PIL import Image, ImageDraw, ImageFont

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "dist", "shots")
os.makedirs(OUT, exist_ok=True)
W, H = 1440, 900
PLUM=(44,22,32); PLUM2=(61,32,48); SAFF=(232,121,43); AMBER=(244,183,64)
PAPER=(250,246,241); INK=(36,16,23); MUT=(138,122,128); LINE=(234,223,214); CARD=(255,255,255); VEG=(22,163,74)
FD="/usr/share/fonts/truetype/dejavu/"
def F(sz, b=False): return ImageFont.truetype(FD+("DejaVuSans-Bold.ttf" if b else "DejaVuSans.ttf"), sz)

def rr(d, xy, r, fill, outline=None, w=1):
    d.rounded_rectangle(xy, radius=r, fill=fill, outline=outline, width=w)

def chip(d, x, y, text, fg, bg):
    f=F(20,True); tw=d.textlength(text,font=f); rr(d,[x,y,x+tw+28,y+40],20,bg); d.text((x+14,y+9),text,font=f,fill=fg)

def base(title, sub):
    img=Image.new("RGB",(W,H),PAPER); d=ImageDraw.Draw(img)
    # sidebar
    rr(d,[0,0,250,H],0,PLUM)
    d.rounded_rectangle([24,28,54,58],radius=9,fill=SAFF); d.text((30,33),"A",font=F(22,True),fill=PLUM)
    d.text((66,32),"Restaurant OS",font=F(20,True),fill=(243,231,221))
    labels=["Dashboard","POS / Billing","Floor & Tables","Kitchen (KDS)","Online Orders","Menu","Inventory","Finance","AI Insights"]
    for i,l in enumerate(labels):
        yy=92+i*52
        if l.lower().startswith(title.split()[0].lower()[:4]): rr(d,[12,yy-8,238,yy+34],10,SAFF)
        d.text((28,yy),l,font=F(18, l.lower().startswith(title.split()[0].lower()[:4])),fill=(255,255,255) if l.lower().startswith(title.split()[0].lower()[:4]) else (217,196,183))
    # topbar
    rr(d,[250,0,W,70],0,CARD); d.line([250,70,W,70],fill=LINE,width=1)
    d.text((282,22),title,font=F(26,True),fill=INK)
    chip(d,W-170,16,"Live",VEG,(234,250,240))
    d.text((282,88),sub,font=F(19),fill=MUT)
    return img,d

def shot_cover():
    img=Image.new("RGB",(W,H),PLUM); d=ImageDraw.Draw(img)
    for i in range(H):
        t=i/H; d.line([(0,i),(W,i)],fill=(int(44+t*20),int(22+t*12),int(32+t*16)))
    d.rounded_rectangle([W//2-70,120,W//2+70,260],radius=28,fill=SAFF)
    d.text((W//2-34,150),"A",font=F(90,True),fill=PLUM)
    d.text((W//2-430,300),"Auxora Restaurant OS",font=F(72,True),fill=(255,255,255))
    sub="AI-powered restaurant operating system"
    f=F(30); d.text((W//2-d.textlength(sub,font=f)/2,392),sub,font=f,fill=(230,210,196))
    feats=["POS & Billing","KDS","Inventory & Recipe","Online Orders","CRM & Loyalty","AI Insights"]
    x=W//2-560
    for i,ft in enumerate(feats):
        fx=x+(i%3)*380; fy=480+(i//3)*110
        rr(d,[fx,fy,fx+350,fy+86],16,(61,32,48))
        d.text((fx+24,fy+28),ft,font=F(26,True),fill=AMBER)
    d.text((W//2-150,760),"by Auxora Systems",font=F(22),fill=(190,160,150))
    img.save(os.path.join(OUT,"01-cover.webp"),"WEBP",quality=90)

def panel(d,x,y,w,h,title):
    rr(d,[x,y,x+w,y+h],14,CARD,LINE,1); d.text((x+18,y+16),title,font=F(15,True),fill=MUT)

def shot_pos():
    img,d=base("POS / Billing","Fast dine-in, takeaway & delivery billing with KOT")
    # menu grid
    for i in range(8):
        cx=290+(i%4)*175; cy=150+(i//4)*150
        rr(d,[cx,cy,cx+160,cy+130],12,CARD,LINE,1)
        d.ellipse([cx+130,cy+12,cx+146,cy+28],outline=VEG,width=2)
        names=["Paneer Tikka","Butter Chicken","Dal Makhani","Veg Biryani","Masala Chai","Butter Naan","Gulab Jamun","Cold Coffee"]
        d.text((cx+14,cy+70),names[i],font=F(16,True),fill=INK); d.text((cx+14,cy+96),"₹"+["240","360","240","260","40","50","90","120"][i],font=F(16,True),fill=SAFF)
    # cart
    rr(d,[1010,110,1420,H-30],14,CARD,LINE,1); d.text((1030,128),"ORD-2412-0007",font=F(18,True),fill=INK)
    rows=[("2× Paneer Tikka","480"),("1× Butter Naan","50"),("3× Masala Chai","120")]
    for i,(n,a) in enumerate(rows):
        d.text((1030,180+i*44),n,font=F(17),fill=INK); d.text((1360,180+i*44),"₹"+a,font=F(17,True),fill=INK)
    d.line([1030,330,1400,330],fill=LINE,width=1)
    d.text((1030,350),"Subtotal",font=F(17),fill=MUT); d.text((1350,350),"₹650",font=F(17),fill=INK)
    d.text((1030,382),"GST 5%",font=F(17),fill=MUT); d.text((1350,382),"₹33",font=F(17),fill=INK)
    d.text((1030,420),"Total",font=F(26,True),fill=INK); d.text((1320,418),"₹683",font=F(26,True),fill=SAFF)
    rr(d,[1030,480,1210,540],10,PLUM); d.text((1082,498),"KOT",font=F(20,True),fill=(255,255,255))
    rr(d,[1225,480,1400,540],10,SAFF); d.text((1285,498),"Pay",font=F(20,True),fill=(255,255,255))
    img.save(os.path.join(OUT,"02-pos.webp"),"WEBP",quality=90)

def shot_kds():
    img,d=base("Kitchen (KDS)","Live kitchen tickets, timers & station routing")
    for i in range(3):
        x=290+i*370
        rr(d,[x,140,x+340,560],12,CARD,LINE,1)
        rr(d,[x,140,x+340,186],12,PLUM); d.text((x+18,152),f"KOT #{7+i} · ORD-00{3+i}",font=F(17,True),fill=(255,255,255))
        its=[["2x Paneer Tikka","1x Butter Naan","3x Masala Chai"],["1x Butter Chicken","2x Garlic Naan"],["1x Veg Biryani","1x Gulab Jamun"]][i]
        for j,it in enumerate(its):
            d.text((x+18,206+j*44),it,font=F(17),fill=INK); d.ellipse([x+300,206+j*44,x+318,224+j*44],outline=SAFF,width=2)
        rr(d,[x+18,500,x+322,544],10,SAFF); d.text((x+90,512),"Mark ready",font=F(17,True),fill=(255,255,255))
    img.save(os.path.join(OUT,"03-kds.webp"),"WEBP",quality=90)

def shot_dash():
    img,d=base("Dashboard","Today's sales, top items & live orders at a glance")
    cards=[("TODAY SALES","₹42,850","128 orders"),("OPEN ORDERS","6","running now"),("AVG BILL","₹335","per order"),("STOCK VALUE","₹88,200","healthy")]
    for i,(l,v,s) in enumerate(cards):
        x=290+i*280; rr(d,[x,150,x+260,290],14,CARD,LINE,1)
        d.text((x+20,172),l,font=F(14,True),fill=MUT); d.text((x+20,200),v,font=F(34,True),fill=INK); d.text((x+20,250),s,font=F(15),fill=MUT)
    panel(d,290,320,700,420,"SALES — LAST 7 DAYS")
    pts=[120,180,150,220,260,300,340]
    mx=max(pts)
    for i,p in enumerate(pts):
        bx=330+i*92; bh=int(p/mx*260); rr(d,[bx,690-bh,bx+56,690],8,SAFF)
    panel(d,1010,320,410,420,"TOP ITEMS TODAY")
    tops=[("Butter Chicken","62"),("Paneer Tikka","54"),("Veg Biryani","48"),("Masala Chai","120"),("Butter Naan","96")]
    for i,(n,q) in enumerate(tops):
        d.text((1030,380+i*58),n,font=F(18,True),fill=INK); d.text((1360,380+i*58),q,font=F(18),fill=MUT)
    img.save(os.path.join(OUT,"04-dashboard.webp"),"WEBP",quality=90)

def shot_ai():
    img,d=base("AI Insights","Owner's daily brief, demand forecast & menu engineering")
    rr(d,[290,140,1420,300],14,(255,250,255),(234,217,245),1)
    d.text((312,160),"✨ Owner's daily brief",font=F(17,True),fill=(109,40,217))
    for i,t in enumerate(["Today ₹42,850 from 128 orders — up 12% vs last Sunday.","Best seller: Butter Chicken (62). Push Paneer Tikka combo tonight.","⚠ Low stock: Paneer, Butter — reorder before dinner rush."]):
        d.text((312,196+i*32),t,font=F(18),fill=INK)
    panel(d,290,330,560,410,"7-DAY SALES FORECAST")
    days=["Mon","Tue","Wed","Thu","Fri","Sat","Sun"]; vals=[38,36,40,44,62,78,70]
    for i,v in enumerate(vals):
        bx=320+i*72; bh=int(v/78*250); rr(d,[bx,690-bh,bx+48,690],8,AMBER); d.text((bx+4,700),days[i],font=F(14),fill=MUT)
    panel(d,870,330,550,410,"MENU ENGINEERING")
    rows=[("Butter Chicken","Star",VEG),("Masala Chai","Plowhorse",(180,102,15)),("Paneer Tikka Platter","Puzzle",(109,40,217)),("Cold Coffee","Dog",(220,38,38))]
    for i,(n,c,col) in enumerate(rows):
        d.text((892,390+i*62),n,font=F(19,True),fill=INK); chip(d,1250,384+i*62,c,(255,255,255),col)
    img.save(os.path.join(OUT,"05-ai.webp"),"WEBP",quality=90)

shot_cover(); shot_pos(); shot_kds(); shot_dash(); shot_ai()
print("shots:", sorted(os.listdir(OUT)))
