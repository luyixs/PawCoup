using System;
using System.Collections.Generic;
using System.Drawing;
using System.Globalization;
using System.Windows.Forms;

// The DIB owned by Layer remains valid until its next UI-thread Present.
// Never read the shared staging buffer from a window message.
sealed class PetLayer : Layer {
    public PetLayer():base(true){}
    public bool Hit(Point screen){return Opaque(screen.X-Origin.X,screen.Y-Origin.Y);}
    protected override void WndProc(ref Message m){
        if(m.Msg==0x21){m.Result=(IntPtr)3;return;} // MA_NOACTIVATE
        if(m.Msg==0x84){
            long value=m.LParam.ToInt64();
            m.Result=Hit(new Point(unchecked((short)value),unchecked((short)(value>>16))))?(IntPtr)1:(IntPtr)(-1);
            return;
        }
        base.WndProc(ref m);
    }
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
    public bool Initialized;
    public PetEntity(int id,string coat,Rectangle area){
        Id=id;Coat=coat;X=area.Right-150;Y=area.Bottom;
    }
    public void Play(string action,long now,int duration){
        Action=action;Stamp=now;Until=now+duration;Due=0;
    }
    public string Request(int seq,long now){
        return string.Format(CultureInfo.InvariantCulture,
            "drawPet {{\"seq\":{0},\"id\":{1},\"coat\":\"{2}\",\"x\":{3:0.##},\"y\":{4:0.##},"+
            "\"vx\":{5:0.##},\"vy\":{6:0.##},\"scale\":{7:0.###},\"now\":{8},\"action\":\"{9}\",\"stamp\":{10},"+
            "\"air\":{11},\"land\":{12},\"edge\":{13}}}",
            seq,Id,Coat,X,Y,Vx,Vy,Scale,now,Action,Stamp,
            Initialized&&Support==null?"true":"false",now-Land<430?now-Land:-1,now<EdgeUntil?Edge:0);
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
    public bool Perch=true;
    int turn;
    public PetWorld(string coat){
        pets.Add(new PetEntity(1,coat,Screen.FromPoint(Cursor.Position).WorkingArea));
    }
    public void Perform(string name){Primary.Play(name,clock,Duration(name));}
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
            if(s.IsTaskbar!=ground||!Eligible(s)||p.Support!=null&&s.Id==p.Support.Id)continue;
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
            p.Target=Find(p.Target,p.TargetOffset);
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
            if(!Eligible(s)||p.X<s.Left||p.X>=s.Right||s.Y<before||s.Y>p.Y)continue;
            if(below==null||s.Y<below.Y)below=s;
        }
        if(below!=null)LandOn(p,below,p.X);
        else if(p.Y>=area.Y)LandOn(p,area,p.X);
    }
    void Ground(PetEntity p,double dt){
        var s=p.Support;
        if(clock>=p.Think&&p.Action==""){
            p.Think=clock+random.Next(6800,16500);
            if(Perch&&random.Next(3)==0&&Jump(p,false,true))return;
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
            var s=Find(p.Support,p.OffsetX);
            if(s==null){
                p.Support=null;p.Vx=p.Vy=0;p.Play("",clock,0);
            }else{
                if(p.X!=s.OriginX+p.OffsetX||p.Y!=s.Y)p.Due=0;
                p.Support=s;p.X=s.OriginX+p.OffsetX;p.Y=s.Y;p.Scale=SizeAt(s);
            }
        }
        if(p.Support==null)Air(p,dt);else Ground(p,dt);
    }
    public void Pause(){
        sampler.Paused=true;
        last=-1;
        foreach(var p in pets){p.Layer.Hide();p.Due=0;}
    }
    public void Step(long now){
        long elapsed=last<0?0:Math.Min(80,now-last);
        last=now;clock+=elapsed;
        sampler.Paused=false;
        surfaces=sampler.Snapshot;
        if(surfaces.Length==0)return;
        foreach(var p in pets){
            if(p.Action!=""&&clock>=p.Until)p.Play("",clock,0);
            Physics(p,elapsed*.001);
        }
    }
    public PetEntity Next(){
        for(int i=0;i<pets.Count;i++){
            turn=(turn+1)%pets.Count;
            var p=pets[turn];
            if(p.Due>clock)continue;
            p.Due=clock+(p.Support!=null&&clock-p.Land>=430&&(p.Action==""||p.Action=="sleep")?32:15);
            return p;
        }
        return null;
    }
    public string Request(PetEntity p,int seq){return p.Request(seq,clock);}
    public void Dispose(){sampler.Dispose();foreach(var p in pets)p.Layer.Dispose();pets.Clear();}
}
