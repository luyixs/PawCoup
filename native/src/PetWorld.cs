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
    public long Stamp,Until,Due;
    public PetEntity(int id,string coat,Rectangle area){
        Id=id;Coat=coat;X=area.Right-150;Y=area.Bottom;
    }
    public void Play(string action,long now,int duration){
        Action=action;Stamp=now;Until=now+duration;Due=0;
    }
    public string Request(int seq,long now){
        return string.Format(CultureInfo.InvariantCulture,
            "drawPet {{\"seq\":{0},\"id\":{1},\"coat\":\"{2}\",\"x\":{3:0.##},\"y\":{4:0.##},"+
            "\"vx\":{5:0.##},\"vy\":{6:0.##},\"scale\":{7:0.###},\"now\":{8},\"action\":\"{9}\",\"stamp\":{10}}}",
            seq,Id,Coat,X,Y,Vx,Vy,Scale,now,Action,Stamp);
    }
}

sealed class PetWorld : IDisposable {
    readonly List<PetEntity> pets=new List<PetEntity>(4);
    public PetEntity Primary {get{return pets[0];}}
    long clock,last=-1;
    int turn;
    public PetWorld(string coat){
        pets.Add(new PetEntity(1,coat,Screen.FromPoint(Cursor.Position).WorkingArea));
    }
    public void Perform(string name){Primary.Play(name,clock,Duration(name));}
    static int Duration(string name){
        switch(name){
            case "sleep":return 15000;
            case "roll":return 1050;
            case "pawLeft":case "pawRight":case "pawBoth":return 610;
            default:return 3000;
        }
    }
    public void Pause(){
        last=-1;
        foreach(var p in pets){p.Layer.Hide();p.Due=0;}
    }
    public void Step(long now){
        long elapsed=last<0?0:Math.Min(80,now-last);
        last=now;clock+=elapsed;
        foreach(var p in pets){
            if(p.Action!=""&&clock>=p.Until)p.Play("",clock,0);
        }
    }
    public PetEntity Next(){
        for(int i=0;i<pets.Count;i++){
            turn=(turn+1)%pets.Count;
            var p=pets[turn];
            if(p.Due>clock)continue;
            p.Due=clock+(p.Action==""||p.Action=="sleep"?32:15);
            return p;
        }
        return null;
    }
    public string Request(PetEntity p,int seq){return p.Request(seq,clock);}
    public void Dispose(){foreach(var p in pets)p.Layer.Dispose();pets.Clear();}
}
