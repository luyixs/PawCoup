using System;
using System.Collections.Generic;
using System.Drawing;
using System.Globalization;
using System.Windows.Forms;
using System.Runtime.InteropServices;
using System.Diagnostics;

// The DIB owned by Layer remains valid until its next UI-thread Present.
// Never read the shared staging buffer from a window message.
sealed class PetLayer : Layer {
    [DllImport("user32.dll")] static extern IntPtr SetCapture(IntPtr window);
    [DllImport("user32.dll")] static extern bool ReleaseCapture();
    [DllImport("user32.dll")] static extern IntPtr GetCapture();
    public Action<int,Point> Input;
    public Action<IntPtr,bool> Drop;
    public void Accept(bool enabled){FileFeeder.Accept(Handle,enabled);}
    public PetLayer():base(true){}
    public void EndCapture(){if(GetCapture()==Handle)ReleaseCapture();}
    public bool Hit(Point screen){return Opaque(screen.X-Origin.X,screen.Y-Origin.Y);}
    protected override void WndProc(ref Message m){
        if(m.Msg==0x233){
            bool inside=FileFeeder.DropInside(m.WParam,point=>Opaque(point.X,point.Y));
            if(Drop!=null)Drop(m.WParam,inside);
            else FileFeeder.FeedAsync(m.WParam,false);
            return;
        }
        if(m.Msg==0x21){m.Result=(IntPtr)3;return;} // MA_NOACTIVATE
        if(m.Msg==0x84){
            long value=m.LParam.ToInt64();
            m.Result=Hit(new Point(unchecked((short)value),unchecked((short)(value>>16))))?(IntPtr)1:(IntPtr)(-1);
            return;
        }
        if(Input!=null){
            switch(m.Msg){
                case 0x201:case 0x203:case 0x200:case 0x202:case 0x205:case 0x20A:case 0x215:
                    Point at=Cursor.Position;
                    if(m.Msg==0x201||m.Msg==0x203)SetCapture(Handle);
                    Input(m.Msg,at);
                    if(m.Msg==0x202)EndCapture();
                    return;
            }
        }
        base.WndProc(ref m);
    }
}

sealed class PetSlot {
    public readonly int Id;
    public readonly string Coat;
    public readonly bool Perch;
    public PetSlot(int id,string coat,bool perch){Id=id;Coat=coat;Perch=perch;}
    public override string ToString(){return Id+","+Coat+","+(Perch?"1":"0");}
}

sealed class PetEntity {
    public readonly int Id;
    public readonly PetLayer Layer=new PetLayer();
    public string Coat,Action="",State="idle";
    public double X,Y,Vx,Vy,Scale=1;
    public long Stamp,Until,Due,Land=-1000,Think,EdgeUntil;
    public Surface Support,Target;
    public double OffsetX,TargetOffset,LaunchX,LaunchY;
    public long LaunchAt;
    public int Edge;
    public bool Initialized,Pressed,Dragging;
    public bool Perch,Lead;
    public int Face;
    public double Space;
    public long SocialAfter,NoticeUntil,NextPounce,RenderedAt=-1;
    public string Notice="";
    public bool Chasing;
    public double AngleRoll;
    public float Beat;
    public Point Down,Last,Hit;
    public double GrabX,GrabY,Arc,Angle,Peak,Start;
    public long Moved,PassAt,HoverAt,Cooldown,OrbitAt;
    public int Passes;
    public bool Vertical,Orbit;
    public PetEntity(int id,string coat,Rectangle area){
        Id=id;Coat=coat;X=area.Right-150;Y=area.Bottom;
    }
    public void Play(string action,long now,int duration){
        if(action!="run")Chasing=false;
        Action=action;Stamp=now;Until=now+duration;Due=0;
    }
    public string Request(int seq,long now){
        return string.Format(CultureInfo.InvariantCulture,
            "drawPet {{\"seq\":{0},\"id\":{1},\"coat\":\"{2}\",\"x\":{3:0.##},\"y\":{4:0.##},"+
            "\"vx\":{5:0.##},\"vy\":{6:0.##},\"scale\":{7:0.###},\"now\":{8},\"action\":\"{9}\",\"stamp\":{10},"+
            "\"air\":{11},\"land\":{12},\"edge\":{13},\"hitX\":{14},\"hitY\":{15},\"drag\":{16},\"face\":{17},\"lead\":{18},\"space\":{19:0.##},\"angle\":{20:0.####},\"notice\":\"{21}\",\"beat\":{22:0.###} }}",
            seq,Id,Coat,X,Y,Vx,Vy,Scale,now,Action,Stamp,
            Initialized&&Support==null?"true":"false",now-Land<430?now-Land:-1,now<EdgeUntil?Edge:0,Hit.X,Hit.Y,Dragging?"true":"false",Face,Lead?"true":"false",Space,AngleRoll,
            now<NoticeUntil?Notice:"",Beat);
    }
}

sealed class PetWorld : IDisposable {
    readonly List<PetEntity> pets=new List<PetEntity>(4);
    public PetEntity Primary {get{return pets[0];}}
    readonly WindowSurfaces sampler=new WindowSurfaces();
    readonly Random random=new Random();
    Surface[] surfaces=new Surface[0];
    long clock,last=-1;
    public double PetScale=1;
    public bool Perch=true,MusicDance;
    AudioMeter meter;
    long remindUntil;
    public void RestReminder(){remindUntil=clock+15000;}
    void Cue(){
        if(clock>=remindUntil)return;
        foreach(var p in pets){
            if(!Available(p)||p.NoticeUntil>clock)continue;
            p.Vx=0;p.Think=clock+6400;p.Play("breakCue",clock,4000);
            Notify(p,"休息一下，伸个懒腰吧",4000);
            remindUntil=0;break;
        }
    }
    void StopMusic(){
        if(meter!=null){meter.Dispose();meter=null;}
    }
    int turn;
    readonly Stopwatch inputTime=Stopwatch.StartNew();
    // The toy uses the same sprite transport, never a roster slot.
    PetEntity yarn;
    public bool HasYarn {get{return yarn!=null;}}
    public Action<PetEntity,IntPtr,bool> Feed;
    public void AcceptFiles(bool on){foreach(var pet in pets)pet.Layer.Accept(on);}
    public bool CanFeed(PetEntity p){return p.Id!=0&&pets.Contains(p)&&!p.Pressed&&p.NoticeUntil<=clock;}
    public void Notify(PetEntity p,string text,int duration){
        // Notices are fixed host strings, never file paths or exception text.
        p.Notice=text.Replace("\\","").Replace("\"","").Replace("\n"," ").Replace("\r"," ");
        p.NoticeUntil=clock+duration;p.Due=0;
    }
    public Action<PetEntity> Context;
    public Action<PetEntity> Interacted;
    void Bind(PetEntity pet){
        pet.Layer.Drop=(drop,inside)=>Feed(pet,drop,inside);
        pet.Layer.Input=(message,point)=>Input(pet,message,point);
    }
    public PetWorld(List<PetSlot> slots){Reconcile(slots);}
    public PetEntity FindPet(int id){
        foreach(var p in pets)if(p.Id==id)return p;
        return null;
    }
    public void Reconcile(List<PetSlot> slots){
        if(slots.Count<1||slots.Count>4)throw new ArgumentOutOfRangeException("slots");
        var area=Screen.FromPoint(Cursor.Position).WorkingArea;
        for(int i=pets.Count-1;i>=0;i--){
            var p=pets[i];
            if(slots.Exists(slot=>slot.Id==p.Id))continue;
            Release(p,false);p.Layer.Dispose();pets.RemoveAt(i);
        }
        foreach(var slot in slots){
            var p=FindPet(slot.Id);
            if(p==null){
                p=new PetEntity(slot.Id,slot.Coat,area);
                p.X=area.Right-Math.Min(area.Width-50,135+90*pets.Count);
                pets.Add(p);Bind(p);
            }
            if(p.Coat!=slot.Coat){p.Coat=slot.Coat;p.Play("",clock,0);}
            p.Perch=slot.Perch;
        }
    }
    public void Perform(string name){
        var p=Primary;
        if(name=="pawLeft"||name=="pawRight")
            p.Hit=new Point((int)(p.X+(name=="pawLeft"?-20:20)*p.Scale),(int)(p.Y-21*p.Scale));
        Command(p,name);
    }
    public void Command(PetEntity p,string name){
        if(!pets.Contains(p)||p.Pressed)return;
        p.Chasing=false;
        p.SocialAfter=clock+12000;
        if(name=="floor"||name=="window"){
            if(!Jump(p,name=="floor",false))p.Play("reaction",clock,Duration("reaction"));
            return;
        }
        p.EdgeUntil=0;p.Orbit=false;p.Passes=0;
        p.Think=clock+Duration(name)+4500;
        p.Play(name,clock,Duration(name));
        if(name=="roll")p.Vx=(p.Vx<0?-1:1)*104*p.Scale;
        if(Interacted!=null)Interacted(p);
    }
    public void Recall(Rectangle area){
        int i=0;
        foreach(var p in pets){
            Release(p,false);
            p.X=area.Left+area.Width*(++i)/(pets.Count+1);p.Y=area.Bottom;
            p.Target=p.Support=null;p.Initialized=false;p.Play("",clock,0);
        }
    }
    void Release(PetEntity p,bool toss){
        if(!p.Pressed)return;
        p.Pressed=false;p.Layer.EndCapture();
        if(!p.Dragging)return;
        p.Dragging=false;
        if(!toss||inputTime.ElapsedMilliseconds-p.Moved>95)p.Vx=p.Vy=0;
        p.Play("",clock,0);
    }
    void Drag(PetEntity p,Point at,long now){
        if(at==p.Last)return;
        if(!p.Dragging){
            if(Math.Abs(at.X-p.Down.X)+Math.Abs(at.Y-p.Down.Y)<5*p.Scale)return;
            p.Dragging=true;p.Support=p.Target=null;p.Initialized=true;
            p.Play("stretch",clock,int.MaxValue);p.Vx=p.Vy=0;
        }
        var floor=Floor(at.X,at.Y);
        if(floor!=null)p.Scale=SizeAt(floor);
        double k=1000.0/Math.Max(8,now-p.Moved),speed=1050*p.Scale;
        p.Vx=Clamp(.35*p.Vx+.65*(at.X-p.Last.X)*k,-speed,speed);
        p.Vy=Clamp(.35*p.Vy+.65*(at.Y-p.Last.Y)*k,-speed,speed);
        p.X=at.X+p.GrabX*p.Scale;p.Y=at.Y+p.GrabY*p.Scale;
        p.Last=at;p.Moved=now;
    }
    void Input(PetEntity p,int msg,Point at){
        long now=inputTime.ElapsedMilliseconds;
        if(msg==0x215){Release(p,false);return;}
        if(msg==0x200&&p.Pressed){Drag(p,at,now);return;}
        if(msg==0x202){
            if(!p.Pressed)return;
            Drag(p,at,now);
            bool tap=!p.Dragging;
            Release(p,true);
            if(tap&&p==yarn){
                p.Support=null;p.Vx=210*p.Scale;p.Vy=-275*p.Scale;
            }else if(tap){p.Hit=at;Command(p,at.X<p.X?"pawLeft":"pawRight");}
            return;
        }
        if(!p.Layer.Hit(at))return;
        if(msg==0x201){
            p.Chasing=false;
            p.Down=p.Last=at;p.Pressed=true;p.Moved=now;
            p.GrabX=(p.X-at.X)/p.Scale;p.GrabY=(p.Y-at.Y)/p.Scale;
            if(p.Support!=null){p.Vx=0;p.Play("",clock,0);}
        }else if(p==yarn)return;
        else if(msg==0x203)Command(p,"signature");
        else if(msg==0x20A)Command(p,"roll");
        else if(msg==0x205&&Context!=null)Context(p);
    }
    // Only sample proximity, never capture or consume input outside the sprite.
    void Gesture(PetEntity p,Point at){
        if(p.Pressed||p.Support==null||clock<p.Cooldown||p.Action!="")return;
        double x=(at.X-p.X)/p.Scale,y=(at.Y-p.Y)/p.Scale+42;
        double radius=Math.Sqrt(x*x+y*y);
        if(radius>=24&&radius<155){
            double angle=Math.Atan2(y,x);
            if(!p.Orbit||clock-p.OrbitAt>5800){p.OrbitAt=clock;p.Arc=0;}
            else{
                double diff=angle-p.Angle;
                double da=Math.Atan2(Math.Sin(diff),Math.Cos(diff));
                p.Arc=Math.Abs(da)<1.4?p.Arc+da:0;
                if(Math.Abs(p.Arc)>11.5){Command(p,"spinFall");p.Cooldown=clock+3800;return;}
            }
            p.Orbit=true;p.Angle=angle;
        }else p.Orbit=false;
        if(!p.Layer.Hit(at)||(p.Orbit&&Math.Abs(p.Arc)>Math.PI)){p.HoverAt=0;return;}
        if(p.HoverAt==0||clock-p.HoverAt>270){
            p.Down=at;p.PassAt=clock;p.Passes=0;p.Peak=p.Start=0;p.Vertical=false;
        }
        p.HoverAt=clock;
        double dx=(at.X-p.Down.X)/p.Scale,dy=(at.Y-p.Down.Y)/p.Scale;
        if(p.Peak==0&&p.Passes==0){
            if(Math.Max(Math.Abs(dx),Math.Abs(dy))<5)return;
            p.Vertical=Math.Abs(dy)>Math.Abs(dx);
        }
        double pos=p.Vertical?dy:dx,span=p.Peak-p.Start;
        if(span==0||(pos-p.Peak)*span>0)p.Peak=pos;
        else if((p.Peak-pos)*Math.Sign(span)>3){
            long elapsed=clock-p.PassAt;
            double width=Math.Abs(span);
            bool slow=width>=7&&width<48&&elapsed>=65&&elapsed<900&&width<.32*elapsed;
            p.Passes=slow?p.Passes+1:0;p.PassAt=clock;p.Start=p.Peak;p.Peak=pos;
            if(p.Passes>=3){Command(p,"affection");p.Cooldown=clock+3500;}
        }
    }
    static int Duration(string name){
        switch(name){
            case "sleep":return 15000;
            case "roll":return 780;
            case "signature":return 3080;
            case "reaction":return 3200;
            case "voice":return 1100;
            case "affection":return 2640;
            case "spinFall":return 2680;
            case "stretch":return 1450;
            case "pawLeft":case "pawRight":case "pawBoth":return name=="pawBoth"?520:420;
            default:return 3000;
        }
    }
    static double Clamp(double x,double lo,double hi){return Math.Max(lo,Math.Min(hi,x));}
    double SizeAt(Surface s){return Math.Min(3.4,PetScale*s.DpiScale);}
    double Margin(Surface s){return Math.Min((s.Right-s.Left)*.4,32*SizeAt(s));}
    bool Eligible(Surface s){
        return s.IsTaskbar||(Perch&&s.Y-s.Area.Top>=92*SizeAt(s));
    }
    Surface Floor(double x,double y){
        Surface best=null;
        double near=double.MaxValue;
        foreach(var s in surfaces){
            if(!s.IsTaskbar)continue;
            double dx=x-Clamp(x,s.Left,s.Right-1),dy=y-Clamp(y,s.Area.Top,s.Y);
            double d=dx*dx+dy*dy;
            if(d<near){near=d;best=s;}
        }
        return best;
    }
    // Offsets are relative to the whole window, not its visible fragment.
    Surface Find(Surface old,double offset){
        foreach(var s in surfaces){
            if(old.Id!=s.Id||!Eligible(s))continue;
            double x=s.OriginX+offset;
            if(x>=s.Left&&x<s.Right)return s;
        }
        return null;
    }
    void LandOn(PetEntity p,Surface s,double x){
        p.Support=s;p.Target=null;p.Scale=SizeAt(s);
        p.X=Clamp(x,s.Left+Margin(s),s.Right-Margin(s));p.Y=s.Y;
        p.OffsetX=p.X-s.OriginX;p.Vx=p.Vy=0;
        if(p.Initialized)p.Land=clock;
        p.Initialized=true;p.Think=clock+random.Next(5400,10900);p.Due=0;
    }
    bool Jump(PetEntity p,bool ground,bool nearby){
        Surface dest=null;int count=0;
        foreach(var s in surfaces){
            if(!ground&&!p.Perch||s.IsTaskbar!=ground||!Eligible(s)||p.Support!=null&&s.Id==p.Support.Id)continue;
            double dx=Math.Abs(Clamp(p.X,s.Left,s.Right)-p.X);
            if(ground&&Floor(p.X,p.Y)!=s)continue;
            if(nearby&&(dx>420*p.Scale||Math.Abs(s.Y-p.Y)>660*p.Scale))continue;
            if(random.Next(++count)==0)dest=s;
        }
        if(dest==null)return false;
        p.Target=dest;p.Support=null;
        p.TargetOffset=Clamp(p.X+random.Next(-100,101),dest.Left+Margin(dest),dest.Right-Margin(dest))-dest.OriginX;
        p.LaunchAt=clock;p.LaunchX=p.X;p.LaunchY=p.Y;
        p.Play("",clock,0);p.EdgeUntil=0;
        return true;
    }
    void Air(PetEntity p,double dt){
        if(p.Target!=null){
            p.Target=p.Perch||p.Target.IsTaskbar?Find(p.Target,p.TargetOffset):null;
            if(p.Target!=null){
                double t=Math.Min(1,(clock-p.LaunchAt)/660.0);
                double x=p.Target.OriginX+p.TargetOffset;
                double h=86*p.Scale+Math.Abs(p.Target.Y-p.LaunchY)*.26;
                p.Vx=(x-p.LaunchX)/.66;p.Vy=(p.Target.Y-p.LaunchY-4*h*(1-2*t))/.66;
                p.X=p.LaunchX+(x-p.LaunchX)*t;
                p.Y=p.LaunchY+(p.Target.Y-p.LaunchY)*t-4*h*t*(1-t);
                var floor=Floor(p.X,p.Y);
                p.Y=Math.Max(p.Y,floor.Area.Top+60*SizeAt(floor));
                if(t>=1)LandOn(p,p.Target,x);
                return;
            }
            p.Vx=p.Vy=0;
        }
        double before=p.Y;
        p.Vy+=1880*p.Scale*dt;
        p.X+=p.Vx*dt;p.Y+=p.Vy*dt;
        var area=Floor(p.X,p.Y);
        p.Scale=SizeAt(area);
        if(p.X<area.Left||p.X>=area.Right){
            p.X=Clamp(p.X,area.Left+Margin(area),area.Right-Margin(area));p.Vx*=-.44;
        }
        if(p.Y<area.Area.Top+54*p.Scale){p.Y=area.Area.Top+54*p.Scale;p.Vy=Math.Abs(p.Vy)*.24;}
        Surface below=null;
        foreach(var s in surfaces){
            if(!s.IsTaskbar&&!p.Perch||!Eligible(s)||p.X<s.Left||p.X>=s.Right||s.Y<before||s.Y>p.Y)continue;
            if(below==null||s.Y<below.Y)below=s;
        }
        if(below!=null)LandOn(p,below,p.X);
        else if(p.Y>=area.Y)LandOn(p,area,p.X);
    }
    void Ground(PetEntity p,double dt){
        var s=p.Support;
        if(clock>=p.Think&&p.Action==""){
            p.Think=clock+random.Next(6800,16500);
            if(Perch&&p.Perch&&random.Next(3)==0&&Jump(p,false,true))return;
            if(random.Next(5)==0){p.Think=clock+45000;return;}
            p.Play("walk",clock,random.Next(1700,4100));
            p.Vx=(random.Next(2)==0?-1:1)*50*p.Scale;
        }
        if(p.Action!="walk"&&p.Action!="run"&&p.Action!="roll"){p.Vx=0;return;}
        double next=p.X+p.Vx*dt;
        int sign=p.Vx<0?-1:1;
        if(next<s.Left+Margin(s)||next>s.Right-Margin(s)){
            // Cross an adjoining work area only when the seam is walkable.
            Surface other=null;
            foreach(var candidate in surfaces){
                if(!s.IsTaskbar||!candidate.IsTaskbar||s==candidate)continue;
                if(Math.Abs(candidate.Y-s.Y)<=48*p.Scale&&
                   Math.Abs(sign<0?s.Left-candidate.Right:s.Right-candidate.Left)<=1){other=candidate;break;}
            }
            if(other==null){
                p.Edge=sign;p.EdgeUntil=clock+1900;p.Vx=0;
                if(p.Action!="roll")p.Play("",clock,0);
                return;
            }
            if(next<s.Left||next>=s.Right){
                p.Support=s=other;p.Y=s.Y;p.Scale=SizeAt(s);
                next=Clamp(next,s.Left,s.Right-1);
            }
        }
        p.X=next;p.OffsetX=p.X-s.OriginX;
    }
    void Physics(PetEntity p,double dt){
        if(!p.Initialized)LandOn(p,Floor(p.X,p.Y),p.X);
        if(p.Support!=null){
            var s=p.Perch||p.Support.IsTaskbar?Find(p.Support,p.OffsetX):null;
            if(s==null){
                p.Support=null;p.Vx=p.Vy=0;p.Play("",clock,0);
            }else{
                if(p.X!=s.OriginX+p.OffsetX||p.Y!=s.Y)p.Due=0;
                p.Support=s;p.X=s.OriginX+p.OffsetX;p.Y=s.Y;p.Scale=SizeAt(s);
            }
        }
        if(p.Support==null)Air(p,dt);else Ground(p,dt);
    }
    static bool Available(PetEntity p){
        return !p.Pressed&&p.Support!=null&&(p.Action==""||p.Action=="walk"||p.Action=="sleep");
    }
    static bool Sleeping(PetEntity p){return p.State=="sleep"||p.Action=="sleep";}
    void Pair(PetEntity p,int face,bool lead,string action,int duration){
        p.Face=face;p.Lead=lead;p.Vx=0;p.EdgeUntil=0;
        p.SocialAfter=clock+random.Next(24000,44000);
        p.Think=clock+duration+random.Next(2400,6200);
        p.Play(action,clock,duration);
    }
    void Separate(PetEntity p,double shift){
        if(!Available(p)&&p.Action!="napTogether"&&p.Action!="play"&&p.Action!="greet")return;
        // A pushed pet must never cross an occluded portion of the ledge.
        var s=p.Support;
        if(s==null||p.Pressed)return;
        double lo=s.Left+Margin(s),hi=s.Right-Margin(s);
        p.X=Clamp(p.X+shift,lo,hi);
        p.OffsetX=p.X-s.OriginX;
        p.Space=Clamp(shift,-1,1);
        if(p.Vx*shift<0)p.Vx=-p.Vx;
    }
    long nextMeeting;
    void Social(double dt){
        bool check=clock>=nextMeeting;
        if(check)nextMeeting=clock+680;
        foreach(var p in pets)p.Space=0;
        for(int i=0;i<pets.Count;i++)for(int j=i+1;j<pets.Count;j++){
            var a=pets[i];var b=pets[j];
            if(a.Support==null||b.Support==null||a.Support.Id!=b.Support.Id||
               a.Support.Left!=b.Support.Left||a.Pressed||b.Pressed)continue;
            double distance=Math.Abs(a.X-b.X),scale=(a.Scale+b.Scale)*.5;
            int face=a.X<=b.X?1:-1;
            double gap=(a.Action=="napTogether"?63:77)*scale;
            if(distance<gap){
                double shift=Math.Min((gap-distance)*.5,dt*80*scale);
                Separate(a,-face*shift);Separate(b,face*shift);
                if(distance<44*scale&&Available(b)&&a.Support.Right-a.Support.Left<gap+2*Margin(a.Support)){
                    // A single-seat ledge cannot accommodate the pair.
                    if(!a.Support.IsTaskbar)Jump(b,true,false);
                    continue;
                }
            }
            if(!check||distance>=110*scale||clock<a.SocialAfter||clock<b.SocialAfter||
               !Available(a)||!Available(b))continue;
            bool nap=Sleeping(a)||Sleeping(b);
            string action=nap?"napTogether":random.Next(2)==0?"greet":"play";
            int duration=nap?9400:action=="greet"?1900:2640;
            bool first=random.Next(2)==0;
            Pair(a,face,first,action,duration);Pair(b,-face,!first,action,duration);
        }
    }
    public void ToggleYarn(){
        if(yarn!=null){
            Release(yarn,false);yarn.Layer.Dispose();yarn=null;
            foreach(var pet in pets)StopChase(pet);
            return;
        }
        var lead=Primary;
        yarn=new PetEntity(0,lead.Coat,Screen.FromPoint(Cursor.Position).WorkingArea){
            X=lead.X-96*lead.Scale,Y=lead.Y-130*lead.Scale,
            Vx=130*lead.Scale,Initialized=true,Scale=lead.Scale
        };
        Bind(yarn);yarn.Layer.Drop=null;
    }
    static double BallRadius(PetEntity ball){return 19*ball.Scale;}
    void BallStep(double dt,Point pointer){
        var b=yarn;
        if(b.Pressed){
            Drag(b,pointer,inputTime.ElapsedMilliseconds);
            if(Win.GetAsyncKeyState(1)>=0)Input(b,0x202,pointer);
            return;
        }
        if(b.Support!=null){
            Surface s=Find(b.Support,b.OffsetX);
            b.Support=s;
            if(s!=null){
                b.Scale=SizeAt(s);b.X=s.OriginX+b.OffsetX;b.Y=s.Y;
                b.Vx*=Math.Exp(-1.18*dt);
                if(Math.Abs(b.Vx)<3)b.Vx=0;
            }
        }
        double prev=b.Y;
        b.X+=b.Vx*dt;b.AngleRoll+=b.Vx*dt/BallRadius(b);
        var area=Floor(b.X,b.Y);
        b.Scale=SizeAt(area);
        double radius=BallRadius(b);
        if(b.X<area.Left+radius||b.X>area.Right-radius){
            int sign=b.X<area.Left+radius?-1:1;
            var next=Floor(b.X+sign*(radius+2),b.Y);
            if(area==next||Math.Abs(area.Y-next.Y)>48*b.Scale){
                b.X=Clamp(b.X,area.Left+radius,area.Right-radius);b.Vx*=-.68;
            }
        }
        if(b.Support!=null){
            b.OffsetX=b.X-b.Support.OriginX;
            if(b.X>=b.Support.Left&&b.X<b.Support.Right)return;
            b.Support=null;
        }
        b.Vy+=1650*b.Scale*dt;b.Y+=b.Vy*dt;
        if(b.Y<area.Area.Top+2*radius){b.Y=area.Area.Top+2*radius;b.Vy=Math.Abs(b.Vy)*.5;}
        Surface landing=null;
        foreach(var s in surfaces){
            if(!Eligible(s)||b.X<s.Left||b.X>=s.Right||prev>s.Y||b.Y<s.Y)continue;
            if(landing==null||s.Y<landing.Y)landing=s;
        }
        if(landing==null&&b.Y>=area.Y)landing=area;
        if(landing==null)return;
        b.Y=landing.Y;
        if(b.Vy>155*b.Scale)b.Vy*=-.48;
        else{b.Vy=0;b.Support=landing;b.OffsetX=b.X-landing.OriginX;}
    }
    void StopChase(PetEntity p){
        if(!p.Chasing)return;
        if(p.Action=="run"){p.Play("",clock,0);p.Vx=0;}
        p.Chasing=false;
    }
    void Chase(PetEntity p){
        var b=yarn;
        double dx=b.X-p.X;
        if(p.Support==null||b.Pressed||p.Pressed||clock<p.NextPounce||
            (!Available(p)&&!p.Chasing)||Sleeping(p)||Math.Abs(dx)>490*p.Scale||
            Math.Abs(b.Y-p.Y)>75*p.Scale||b.X<p.Support.Left||b.X>=p.Support.Right){
            StopChase(p);return;
        }
        int sign=dx<0?-1:1;
        if(Math.Abs(dx)<63*p.Scale&&Math.Abs(b.Y-p.Y)<42*p.Scale){
            p.Chasing=false;p.Vx=0;p.NextPounce=clock+1750;
            p.Hit=new Point((int)b.X,(int)(b.Y-BallRadius(b)));
            string swipe=sign<0?"pawLeft":"pawRight";
            p.Play(swipe,clock,Duration(swipe));
            b.Support=null;b.Vx=sign*random.Next(232,370)*b.Scale;b.Vy=-210*b.Scale;b.Due=0;
            return;
        }
        if(Math.Abs(b.Vx)<6&&!p.Chasing)return;
        if(!p.Chasing){p.Play("run",clock,900);p.Chasing=true;}
        p.Until=clock+900;p.Vx=sign*164*p.Scale;
    }
    public void Pause(){
        StopMusic();remindUntil=0;
        sampler.Paused=true;
        if(yarn!=null){Release(yarn,false);yarn.Layer.Hide();yarn.Due=0;}
        last=-1;
        foreach(var p in pets){Release(p,false);p.Layer.Hide();p.Due=0;p.Orbit=false;p.HoverAt=0;}
    }
    public void Step(long now){
        long elapsed=last<0?0:Math.Min(80,now-last);
        last=now;clock+=elapsed;
        sampler.Paused=false;
        surfaces=sampler.Snapshot;
        if(surfaces.Length==0)return;
        if(!MusicDance)StopMusic();
        else if(meter==null)meter=new AudioMeter();
        float beat=meter==null?0:meter.Beat;
        Cue();
        var pointer=Cursor.Position;
        if(yarn!=null)BallStep(elapsed*.001,pointer);
        foreach(var p in pets){
            p.Beat=beat;
            if(p.Action!=""&&clock>=p.Until){p.Face=0;p.Play("",clock,0);}
            if(p.Pressed){
                // A non-activating window can lose capture across applications.
                Drag(p,pointer,inputTime.ElapsedMilliseconds);
                if(Win.GetAsyncKeyState(1)>=0)Input(p,0x202,pointer);
                else continue;
            }
            if(yarn!=null)Chase(p);
            Physics(p,elapsed*.001);
            Gesture(p,pointer);
        }
        if(pets.Count>1)Social(elapsed*.001);
    }
    public PetEntity Next(){
        int count=pets.Count+(yarn==null?0:1);
        for(int i=0;i<count;i++){
            turn=(turn+1)%count;
            var p=turn==pets.Count?yarn:pets[turn];
            // A mouse event can dirty the pose during a frame. Never let
            // it requeue the same sprite until the simulation advances.
            if(p.Due>clock||p.RenderedAt==clock)continue;
            p.RenderedAt=clock;
            p.Due=clock+(p.Support!=null&&(p!=yarn||p.Vx==0)&&clock-p.Land>=430&&(p.Action==""||p.Action=="sleep")?30:15);
            return p;
        }
        return null;
    }
    public string Request(PetEntity p,int seq){return p.Request(seq,clock);}
    public void Dispose(){Pause();sampler.Dispose();if(yarn!=null)yarn.Layer.Dispose();foreach(var p in pets)p.Layer.Dispose();pets.Clear();}
}
