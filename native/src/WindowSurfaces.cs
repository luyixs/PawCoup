using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Threading;

// All coordinates are physical pixels in the signed virtual desktop.
// Each visible fragment of the same window retains its original anchor.
internal sealed class Surface {
    public readonly string Id;
    public readonly IntPtr Hwnd;
    public readonly int Left,Right,Y,OriginX;
    public readonly Rectangle Area;
    public readonly double DpiScale;
    public bool IsTaskbar {get{return Hwnd==IntPtr.Zero;}}
    public Surface(string id,IntPtr hwnd,int left,int right,int y,int origin,Rectangle area,double dpi){
        Id=id;Hwnd=hwnd;Left=left;Right=right;Y=y;OriginX=origin;Area=area;DpiScale=dpi;
    }
}

internal sealed class WindowSurfaces : IDisposable {
    const int DWMWA_EXTENDED_FRAME_BOUNDS=9,DWMWA_CLOAKED=14,GWL_EXSTYLE=-20,WS_EX_TOOLWINDOW=0x80;
    const int MinWidth=96;
    [StructLayout(LayoutKind.Sequential)] struct Rect {
        public int Left,Top,Right,Bottom;
        public Rectangle Bounds {get{return Rectangle.FromLTRB(Left,Top,Right,Bottom);}}
    }
    [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)] struct MonitorInfo {
        public int Size;
        public Rect Bounds,Work;
        public uint Flags;
        [MarshalAs(UnmanagedType.ByValTStr,SizeConst=32)] public string Device;
    }
    delegate bool MonitorProc(IntPtr monitor,IntPtr dc,IntPtr bounds,IntPtr state);
    [DllImport("user32.dll")] static extern bool EnumDisplayMonitors(IntPtr dc,IntPtr clip,MonitorProc callback,IntPtr state);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern bool GetMonitorInfo(IntPtr monitor,ref MonitorInfo info);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr hwnd);
    [DllImport("user32.dll")] static extern IntPtr GetShellWindow();
    [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr hwnd,int index);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hwnd,out Rect rect);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr hwnd,int attr,out Rect rect,int size);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr hwnd,int attr,out int value,int size);

    readonly Timer timer;
    readonly uint pid;
    int busy;
    volatile bool disposed,paused;
    volatile Surface[] snapshot=new Surface[0];
    public Surface[] Snapshot {get{return snapshot;}}
    public WindowSurfaces(){
        using(var process=Process.GetCurrentProcess())pid=(uint)process.Id;
        timer=new Timer(Sample,null,0,100);
    }
    public bool Paused {
        set {
            if(disposed||paused==value)return;
            paused=value;
            timer.Change(value?Timeout.Infinite:0,100);
        }
    }
    public void Dispose(){disposed=true;timer.Dispose();}
    void Sample(object state){
        if(disposed||paused||Interlocked.Exchange(ref busy,1)!=0)return;
        try{
            Surface[] next=Read();
            if(!disposed&&!paused&&next!=null)snapshot=next;
        }catch(ExternalException){ /* Retain the last complete layout during display changes. */ }
        finally{Interlocked.Exchange(ref busy,0);}
    }
    Surface[] Read(){
        var floors=new List<Surface>();
        bool complete=EnumDisplayMonitors(IntPtr.Zero,IntPtr.Zero,delegate(IntPtr monitor,IntPtr dc,IntPtr bounds,IntPtr state){
            var info=new MonitorInfo{Size=Marshal.SizeOf(typeof(MonitorInfo))};
            if(!GetMonitorInfo(monitor,ref info))return false;
            var area=info.Work.Bounds;
            if(area.Width<=0||area.Height<=0)return true;
            uint x,y;
            double dpi=Win.GetDpiForMonitor(monitor,0,out x,out y)==0&&x>0?x/96.0:1;
            floors.Add(new Surface("floor:"+info.Device,IntPtr.Zero,area.Left,area.Right,area.Bottom,area.Left,area,dpi));
            return true;
        },IntPtr.Zero);
        if(!complete||floors.Count==0)return null;

        var result=new List<Surface>(floors);
        var above=new List<Rectangle>();
        var cuts=new List<Rectangle>();
        IntPtr shell=GetShellWindow();
        complete=Win.EnumWindows(delegate(IntPtr hwnd,IntPtr state){
            if(disposed||paused)return false;
            uint owner;
            if(hwnd==shell||!Win.IsWindowVisible(hwnd)||IsIconic(hwnd)||
                Win.GetWindowThreadProcessId(hwnd,out owner)==0||owner==pid||
                (GetWindowLong(hwnd,GWL_EXSTYLE)&WS_EX_TOOLWINDOW)!=0)return true;
            int cloaked;
            if(DwmGetWindowAttribute(hwnd,DWMWA_CLOAKED,out cloaked,4)==0&&cloaked!=0)return true;
            Rect frame;
            if(DwmGetWindowAttribute(hwnd,DWMWA_EXTENDED_FRAME_BOUNDS,out frame,16)!=0&&
                !GetWindowRect(hwnd,out frame))return true;
            var rect=frame.Bounds;
            if(rect.Width<=0||rect.Height<=0)return true;
            // Maximized and fullscreen windows still obscure the windows below.
            if(rect.Width>=MinWidth&&!IsZoomed(hwnd)){
                string id="window:"+owner+":"+hwnd.ToInt64();
                foreach(var floor in floors){
                    var area=floor.Area;
                    if(rect.Top<area.Top+64*floor.DpiScale||rect.Top>=area.Bottom)continue;
                    int left=Math.Max(rect.Left,area.Left),right=Math.Min(rect.Right,area.Right);
                    if(right-left<MinWidth)continue;
                    cuts.Clear();
                    foreach(var cover in above)
                        if(cover.Top<=rect.Top&&cover.Bottom>rect.Top&&cover.Left<right&&cover.Right>left)
                            cuts.Add(cover);
                    cuts.Sort((a,b)=>a.Left.CompareTo(b.Left));
                    foreach(var cover in cuts){
                        if(cover.Left-left>=MinWidth)
                            result.Add(new Surface(id,hwnd,left,cover.Left,rect.Top,rect.Left,area,floor.DpiScale));
                        left=Math.Max(left,cover.Right);
                        if(left>=right)break;
                    }
                    if(right-left>=MinWidth)
                        result.Add(new Surface(id,hwnd,left,right,rect.Top,rect.Left,area,floor.DpiScale));
                }
            }
            above.Add(rect);
            return true;
        },IntPtr.Zero);
        return complete?result.ToArray():null;
    }
}
