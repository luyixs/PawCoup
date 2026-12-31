// Explicit integration probe. Only switch when invoked with --roundtrip.
// Run independently from the control panel and without any other cursor replacement app.
using System;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Security.Cryptography;
using System.Threading;
using System.Diagnostics;
class SwitchProbe {
    [DllImport("user32.dll")]static extern bool DrawIconEx(IntPtr dc,int x,int y,IntPtr cur,int w,int h,uint step,IntPtr brush,uint flags);
    static string PixelStamp(IntPtr h){
        using(var b=new Bitmap(64,64,PixelFormat.Format32bppArgb)){
            using(var g=Graphics.FromImage(b)){
                g.Clear(Color.FromArgb(255,145,170,155));var dc=g.GetHdc();
                try{if(!DrawIconEx(dc,0,0,h,64,64,0,IntPtr.Zero,3))throw new Exception("DrawIconEx");}
                finally{g.ReleaseHdc(dc);}
            }
            using(var stream=new MemoryStream()){
                b.Save(stream,ImageFormat.Png);
                using(var hasher=SHA256.Create())return BitConverter.ToString(hasher.ComputeHash(stream.ToArray())).Replace("-","").Substring(0,20);
            }
        }
    }
    static string[] Sample(){
        var stamps=new string[4];int n=0;
        foreach(uint role in Win.Roles) stamps[n++]=PixelStamp(Win.LoadCursor(IntPtr.Zero,(IntPtr)role));
        return stamps;
    }
    static string Role(){
        Win.CursorInfo ci=new Win.CursorInfo();ci.size=Marshal.SizeOf(ci);
        if(!Win.GetCursorInfo(ref ci))return "unavailable";
        foreach(var id in Win.Roles)if(ci.handle==Win.LoadCursor(IntPtr.Zero,(IntPtr)id))return "standard "+id+" flags="+ci.flags;
        foreach(int id in new[]{32513,32515,32516,32642,32643,32644,32645,32646,32648,32651})if(ci.handle==Win.LoadCursor(IntPtr.Zero,(IntPtr)id))return "preserved "+id;
        return "app-specific flags="+ci.flags;
    }
    static void Print(string s,string[] x){Console.WriteLine(s+": "+String.Join(" ",x));}
    [STAThread]static int Main(string[] args){
        Win.SetProcessDpiAwarenessContext(new IntPtr(-4));
        if(args.Length==4&&args[0]=="--guard")return Guard.Run(args);
        using(var f=new Form()){
            IntPtr h=f.Handle;
            bool hot=Win.RegisterHotKey(h,4120,0x4003,0x79);
            bool mouse=Win.RegisterMouse(h,true);
            Console.WriteLine("Ctrl+Alt+F10="+hot+" Raw mouse="+mouse);
            if(mouse)Win.RegisterMouse(h,false);
            if(hot)Win.UnregisterHotKey(h,4120);
            if(!mouse||!hot)return 4;
        }
        string[] before=Sample(),during=null;
        Print("before",before);Console.WriteLine("pointer before: "+Role());
        if(args.Length!=1||args[0]!="--roundtrip")return 0;
        if(Process.GetProcessesByName("PawCoup").Length>0||Process.GetProcessesByName("PetCursor").Length>0)return 5;
        Console.WriteLine("temporary visible precision marker, restore on end");
        string cur;
        using(var guard=new Guard(false)){
            guard.Start(true);guard.Pulse();
            during=Sample();cur=Role();
        }
        string[] after=Sample();
        Print("temporary",during);Console.WriteLine("pointer active: "+cur);
        Print("after",after);Console.WriteLine("pointer after: "+Role());
        for(int i=0;i<4;i++)if(before[i]!=after[i]){Console.WriteLine("DIFFERENT after restore: "+Win.Roles[i]);return 1;}
        for(int i=0;i<4;i++)if(during[i]==before[i]){Console.WriteLine("no change: "+Win.Roles[i]);return 2;}
        Console.WriteLine("PASS: actual four system cursor role images changed and restored");
        return 0;
    }
}
