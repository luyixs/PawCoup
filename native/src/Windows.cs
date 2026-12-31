using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;

static class Win {
    internal static readonly uint[] Roles={32512,32649,32514,32650}; // normal, link, wait, app-starting
    // RAWMOUSE.ulRawButtons bits: 1 left, 2 right, 4 middle, 0x10 XButton1, 0x20 XButton2
    internal const int EdgeX1=8,EdgeX2=16;
    // SHQueryUserNotificationState: full-screen game or presentation mode
    internal const int QUNS_RUNNING_D3D_FULL_SCREEN=3,QUNS_PRESENTATION_MODE=4;
    [StructLayout(LayoutKind.Sequential)] internal struct CursorInfo { public int size, flags; public IntPtr handle; public Point position; }
    [StructLayout(LayoutKind.Sequential)] struct IconInfo { public int icon,x,y; public IntPtr mask,color; }
    [StructLayout(LayoutKind.Sequential)] internal struct Device { public ushort page,usage;public uint flags;public IntPtr target; }
    [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr context);
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] public static extern bool GetCursorInfo(ref CursorInfo info);
    [DllImport("user32.dll")] public static extern IntPtr LoadCursor(IntPtr module,IntPtr name);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] internal static extern IntPtr LoadCursorFromFile(string path);
    [DllImport("user32.dll")] public static extern bool DestroyCursor(IntPtr c);
    [DllImport("user32.dll",SetLastError=true)] static extern bool SetSystemCursor(IntPtr h,uint id);
    [DllImport("user32.dll",SetLastError=true)] static extern bool SystemParametersInfo(uint code,uint param,IntPtr data,uint flags);
    [DllImport("user32.dll")] static extern bool GetIconInfo(IntPtr h,out IconInfo data);
    [DllImport("user32.dll")] static extern IntPtr CreateIconIndirect(ref IconInfo data);
    [DllImport("user32.dll")] static extern bool DestroyIcon(IntPtr h);
    [DllImport("gdi32.dll")] public static extern bool DeleteObject(IntPtr h);
    [DllImport("user32.dll")] public static extern short GetKeyState(int key);
    [DllImport("imm32.dll")] static extern IntPtr ImmGetDefaultIMEWnd(IntPtr hwnd);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)]
    static extern IntPtr SendMessageTimeout(IntPtr hwnd,uint msg,IntPtr wParam,IntPtr lParam,uint flags,uint timeout,out UIntPtr result);
    [StructLayout(LayoutKind.Sequential)] struct GuiThreadInfo {
        public uint size,flags;
        public IntPtr hwndActive,hwndFocus,hwndCapture,hwndMenuOwner,hwndMoveSize,hwndCaret;
        public int left,top,right,bottom;
    }
    [DllImport("user32.dll")] static extern bool GetGUIThreadInfo(uint thread,ref GuiThreadInfo info);
    [DllImport("user32.dll")] static extern IntPtr GetKeyboardLayout(uint thread);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern uint MapVirtualKey(uint code,uint map);
    // MAPVK_VSC_TO_VK_EX distinguishes the two Shift keys. Only sample
    // switch modifiers, never typed characters or a global keyboard hook.
    static readonly int leftShift=(int)MapVirtualKey(0x2a,3),rightShift=(int)MapVirtualKey(0x36,3);
    internal static bool SwitchingLayout(){
        return GetAsyncKeyState(leftShift)<0||GetAsyncKeyState(rightShift)<0||
            ((GetAsyncKeyState(0x5b)<0||GetAsyncKeyState(0x5c)<0)&&GetAsyncKeyState(0x20)<0);
    }
    internal struct InputStatus {
        public bool Available,IsChinese,SignalChanged;
        public string LayoutHex,Method;
        public IntPtr Window,Focus,Layout,Ime;
        public bool? Open,Native,UseOpen;
    }
    static bool? QueryIme(IntPtr ime,int command){
        const uint WM_IME_CONTROL=0x0283,SMTO_ABORTIFHUNG=2;
        UIntPtr result;
        if(SendMessageTimeout(ime,WM_IME_CONTROL,(IntPtr)command,IntPtr.Zero,
                SMTO_ABORTIFHUNG,25,out result)==IntPtr.Zero)return null;
        ulong value=result.ToUInt64();
        if(value>0xffff)return null;
        return command==1?(value&1)!=0:value!=0;
    }
    // Called only on a worker. A failed query is unknown, not EN. Some
    // engines expose one live flag and a permanently fixed second flag.
    internal static InputStatus NativeInput(InputStatus previous){
        const int IMC_GETOPENSTATUS=5,IMC_GETCONVERSIONMODE=1;
        var sample=new InputStatus{Window=GetForegroundWindow(),Method="不可用",LayoutHex="—"};
        if(sample.Window==IntPtr.Zero)return sample;
        uint pid;
        uint thread=GetWindowThreadProcessId(sample.Window,out pid);
        if(thread==0)return sample;
        var info=new GuiThreadInfo();
        info.size=(uint)Marshal.SizeOf(info);
        if(GetGUIThreadInfo(thread,ref info))
            sample.Focus=info.hwndFocus!=IntPtr.Zero?info.hwndFocus:info.hwndActive;
        if(sample.Focus==IntPtr.Zero)sample.Focus=sample.Window;
        uint focused=GetWindowThreadProcessId(sample.Focus,out pid);
        sample.Layout=GetKeyboardLayout(focused!=0?focused:thread);
        if(sample.Layout==IntPtr.Zero)return sample;
        int langId=(int)(sample.Layout.ToInt64()&0xffff),primary=langId&0x3ff;
        sample.LayoutHex="0x"+langId.ToString("X4");
        if(primary!=4&&primary!=17&&primary!=18){
            sample.Available=true;sample.Method="HKL";return sample;
        }
        IntPtr first=ImmGetDefaultIMEWnd(sample.Focus);
        string source="焦点";
        for(int i=0;i<2;i++){
            if(i==1&&sample.Focus==sample.Window)break;
            IntPtr ime=i==0?first:ImmGetDefaultIMEWnd(sample.Window);
            if(ime==IntPtr.Zero||(i==1&&ime==first))continue;
            bool? open=QueryIme(ime,IMC_GETOPENSTATUS);
            bool? mode=QueryIme(ime,IMC_GETCONVERSIONMODE);
            if(!open.HasValue&&!mode.HasValue)continue;
            if(sample.Available&&(!open.HasValue||!mode.HasValue))continue;
            sample.Available=true;sample.Ime=ime;sample.Open=open;sample.Native=mode;
            source=i==0?"焦点":"顶层";
            if(open.HasValue&&mode.HasValue)break;
        }
        if(!sample.Available)return sample;
        if(previous.Available&&previous.Window==sample.Window&&previous.Layout==sample.Layout&&previous.Ime==sample.Ime){
            sample.UseOpen=previous.UseOpen;
            bool openChanged=previous.Open.HasValue&&sample.Open.HasValue&&previous.Open!=sample.Open;
            bool modeChanged=previous.Native.HasValue&&sample.Native.HasValue&&previous.Native!=sample.Native;
            bool sameSignals=previous.Open.HasValue==sample.Open.HasValue&&previous.Native.HasValue==sample.Native.HasValue;
            if(sameSignals&&openChanged!=modeChanged){
                sample.UseOpen=openChanged;
                sample.SignalChanged=true;
            }
        }
        // Both off and both on are unambiguous. For the mixed cases
        // prefer conversion on TSF until a changing open-only flag is seen.
        bool useOpen=!sample.Native.HasValue||(sample.Open.HasValue&&sample.UseOpen==true);
        sample.IsChinese=useOpen?sample.Open.Value:sample.Native.Value;
        sample.Method=source+(useOpen?" · OPEN":" · MODE");
        return sample;
    }
    [DllImport("user32.dll")] public static extern short GetAsyncKeyState(int key);
    [DllImport("user32.dll")] public static extern bool RegisterHotKey(IntPtr hwnd,int id,uint flags,uint vk);
    [DllImport("user32.dll")] public static extern bool UnregisterHotKey(IntPtr hwnd,int id);
    [DllImport("user32.dll")] public static extern bool RegisterRawInputDevices(Device[] devices,uint count,uint size);
    [DllImport("user32.dll")] static extern uint GetRawInputData(IntPtr raw,uint cmd,IntPtr data,ref uint size,uint header);
    [DllImport("user32.dll")] public static extern IntPtr MonitorFromPoint(Point p,uint flags);
    [DllImport("shcore.dll")] public static extern int GetDpiForMonitor(IntPtr m,int type,out uint x,out uint y);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h,int msg,IntPtr w,IntPtr l);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern IntPtr FindWindow(string cls,string title);
    [DllImport("user32.dll")] public static extern uint GetDoubleClickTime();
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h,out uint pid);
    [DllImport("kernel32.dll")] public static extern IntPtr OpenProcess(uint access,bool inherit,uint pid);
    [DllImport("kernel32.dll")] public static extern bool CloseHandle(IntPtr h);
    internal delegate bool EnumProc(IntPtr window,IntPtr state);
    [DllImport("user32.dll")] internal static extern bool EnumWindows(EnumProc callback,IntPtr state);
    [DllImport("user32.dll")] internal static extern bool IsWindowVisible(IntPtr window);
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr handle,uint flags,StringBuilder path,ref int size);
    [DllImport("shell32.dll")] public static extern int SHQueryUserNotificationState(out int state);
    [DllImport("wtsapi32.dll")] public static extern bool WTSRegisterSessionNotification(IntPtr hwnd,uint flags);
    [DllImport("wtsapi32.dll")] public static extern bool WTSUnRegisterSessionNotification(IntPtr hwnd);
    [DllImport("user32.dll")] public static extern IntPtr GetDC(IntPtr window);
    [DllImport("user32.dll")] public static extern int ReleaseDC(IntPtr window,IntPtr dc);
    [DllImport("gdi32.dll")] public static extern uint GetPixel(IntPtr dc,int x,int y);
    static string WindowProcess(IntPtr window,uint skip){
        uint pid;
        if(window==IntPtr.Zero||GetWindowThreadProcessId(window,out pid)==0||pid==skip)return "";
        IntPtr h=OpenProcess(0x1000,false,pid); // PROCESS_QUERY_LIMITED_INFORMATION
        if(h==IntPtr.Zero)return "";
        try{
            int size=1024;
            var path=new StringBuilder(size);
            return QueryFullProcessImageName(h,0,path,ref size)?Path.GetFileName(path.ToString()):"";
        }catch{return "";}
        finally{CloseHandle(h);}
    }
    public static string ForegroundProcess(){return WindowProcess(GetForegroundWindow(),0);}
    public static string[] VisibleProcesses(){
        var names=new SortedSet<string>(StringComparer.OrdinalIgnoreCase);
        using(var self=Process.GetCurrentProcess()){
            uint skip=(uint)self.Id;
            EnumWindows(delegate(IntPtr window,IntPtr state){
                if(IsWindowVisible(window)){
                    string name=WindowProcess(window,skip);
                    if(name.Length!=0)names.Add(name);
                }
                return true;
            },IntPtr.Zero);
        }
        var result=new string[names.Count];names.CopyTo(result);return result;
    }
    public static bool RegisterMouse(IntPtr hwnd,bool listen) {
        var d=new Device{page=1,usage=2,flags=listen?0x100U:1U,target=listen?hwnd:IntPtr.Zero};
        return RegisterRawInputDevices(new[]{d},1,(uint)Marshal.SizeOf(d));
    }
    public static unsafe void Mouse(IntPtr handle,ref int wheel,ref int edges) {
        // RAWINPUTHEADER is 24 bytes on x64. Only read mouse button transitions and wheel delta.
        uint length=64;
        byte* ptr=stackalloc byte[64];
        uint result=GetRawInputData(handle,0x10000003,(IntPtr)ptr,ref length,24);
        if(result==uint.MaxValue||result<32||*(uint*)ptr!=0)return;
        ushort flags=*(ushort*)(ptr+28);
        if((flags&1)!=0)edges|=1;
        if((flags&4)!=0)edges|=2;
        if((flags&16)!=0)edges|=4;
        // usButtonFlags and usButtonData are the 16-bit pair at +28 and +30.
        if((flags&0x40)!=0)edges|=EdgeX1;
        if((flags&0x100)!=0)edges|=EdgeX2;
        if((flags&0xc00)!=0)wheel=Math.Max(-1800,Math.Min(1800,wheel+*(short*)(ptr+30)));
    }
    static void DrawPaw(Graphics g){
        // A light keyline keeps the four toes visible over either theme.
        // The contrasting dot in the central pad is the exact hotspot.
        var toes=new[]{new Rectangle(2,6,4,5),new Rectangle(6,2,4,6),
            new Rectangle(11,2,4,6),new Rectangle(15,6,4,5)};
        using(var pad=new System.Drawing.Drawing2D.GraphicsPath())
        using(var edge=new Pen(Color.White,2.5f)){
            pad.AddBezier(5,15,5,12,8,9,10,9);
            pad.AddBezier(10,9,13,9,16,12,16,15);
            pad.AddBezier(16,15,16,19,12,17,10,17);
            pad.AddBezier(10,17,8,17,5,19,5,15);
            pad.CloseFigure();
            g.DrawPath(edge,pad);
            foreach(var toe in toes)g.DrawEllipse(edge,toe);
            g.FillPath(Brushes.Black,pad);
            foreach(var toe in toes)g.FillEllipse(Brushes.Black,toe);
            g.FillEllipse(Brushes.White,9,12,3,3);
        }
    }
    public static IntPtr Marker(bool exact,bool paw=false) {
        using(var bitmap=new Bitmap(32,32,PixelFormat.Format32bppArgb)) {
            using(var g=Graphics.FromImage(bitmap)) {
                if(exact){
                    g.SmoothingMode=System.Drawing.Drawing2D.SmoothingMode.AntiAlias;
                    if(paw)DrawPaw(g);
                    else {g.FillEllipse(Brushes.White,0,0,6,6);g.FillEllipse(Brushes.Black,1,1,4,4);}
                } else bitmap.SetPixel(3,3,Color.FromArgb(3,30,30,30));
            }
            var icon=bitmap.GetHicon();IconInfo i;
            try {if(!GetIconInfo(icon,out i))return IntPtr.Zero;}finally{DestroyIcon(icon);}
            i.icon=0;i.x=exact&&paw?10:3;i.y=exact&&paw?13:3;
            try{return CreateIconIndirect(ref i);}finally{DeleteObject(i.mask);DeleteObject(i.color);}
        }
    }
    public static bool Install(bool exact,bool paw) {
        foreach(uint role in Roles){
            IntPtr h=Marker(exact,paw);
            if(h==IntPtr.Zero)return false;
            // SetSystemCursor takes ownership of the new handle. Guard.Run restores even a partial install.
            if(!SetSystemCursor(h,role))return false;
        }
        return true;
    }
    public static bool Restore(){
        for(int n=0;n<3;n++){
            if(SystemParametersInfo(0x57,0,IntPtr.Zero,0))return true;
            Thread.Sleep(80);
        }
        return false;
    }
}

// This helper owns the reversible system change. It never changes the registry cursor scheme.
sealed class Guard : IDisposable {
    readonly string key="Local\\PawCoup-"+Guid.NewGuid().ToString("N");
    readonly EventWaitHandle stop, ready, beat, pawMode, styleChanged;
    Process child;
    readonly bool test;
    public Guard(bool dry){
        test=dry;
        stop=new EventWaitHandle(false,EventResetMode.ManualReset,key+"end");
        ready=new EventWaitHandle(false,EventResetMode.AutoReset,key+"ok");
        pawMode=new EventWaitHandle(false,EventResetMode.ManualReset,key+"paw");
        styleChanged=new EventWaitHandle(false,EventResetMode.AutoReset,key+"style");
        beat=new EventWaitHandle(false,EventResetMode.AutoReset,key+"live");
    }
    Task starting;
    bool announced;
    public void SetStyle(bool paw){
        // The state and notification are separate so repeated edits can
        // coalesce without losing the last selection during startup.
        if(paw)pawMode.Set();else pawMode.Reset();
        styleChanged.Set();
    }
    public void Start(bool exact,bool paw){
        if(paw)pawMode.Set();
        if(test)StartChild(exact);
        else starting=Task.Run(()=>StartChild(exact));
    }
    void StartChild(bool exact){
        child=Process.Start(new ProcessStartInfo(Application.ExecutablePath,
           "--guard "+Process.GetCurrentProcess().Id+" "+key+" "+(test?"test":exact?"dot":"natural")){UseShellExecute=false,CreateNoWindow=true});
        var t=Stopwatch.StartNew();
        while(!ready.WaitOne(25)){
            if(child.HasExited||t.ElapsedMilliseconds>4000)throw new Exception("光标保护进程未就绪，已取消启用。");
        }
        beat.Set();
    }
    // Never wait for process creation or teardown on the motion timer.
    public bool Pulse(){
        if(starting!=null){
            if(!starting.IsCompleted)return false;
            starting.GetAwaiter().GetResult();
            starting=null;
        }
        if(child==null||child.HasExited)throw new Exception("光标保护已结束，请重新启用。");
        beat.Set();
        if(announced)return ready.WaitOne(0);
        announced=true;return true;
    }
    public void Cancel(){stop.Set();}
    public void Dispose(){
        Cancel();
        try{
            if(starting!=null)try{starting.GetAwaiter().GetResult();}catch{/* cancelled during start */}
            if(child!=null){
                bool ended=child.WaitForExit(2300);
                if(!ended||child.ExitCode!=0){
                    if(!test&&!Win.Restore())throw new Win32Exception(Marshal.GetLastWin32Error(),"无法重新应用系统光标。");
                    if(!ended)throw new TimeoutException("保护进程未按时退出，请退出程序后恢复光标。");
                }
            }
        }finally{
            if(child!=null)child.Dispose();
            stop.Dispose();ready.Dispose();beat.Dispose();pawMode.Dispose();styleChanged.Dispose();
        }
    }
    public static int Run(string[] args){
        bool modified=false,ok=false,restored=true;
        try{
            using(var parent=Process.GetProcessById(int.Parse(args[1])))
            using(var end=EventWaitHandle.OpenExisting(args[2]+"end"))
            using(var started=EventWaitHandle.OpenExisting(args[2]+"ok"))
            using(var paw=EventWaitHandle.OpenExisting(args[2]+"paw"))
            using(var changed=EventWaitHandle.OpenExisting(args[2]+"style"))
            using(var pulse=EventWaitHandle.OpenExisting(args[2]+"live")){
                var handle=parent.Handle;
                if(end.WaitOne(0)||parent.HasExited)return 1;
                modified=args[3]!="test";
                bool exact=args[3]=="dot";
                if(modified&&!Win.Install(exact,paw.WaitOne(0)))return 2;
                if(end.WaitOne(0)||parent.HasExited)return 1;
                started.Set();
                var elapsed=Stopwatch.StartNew();
                var signals=new WaitHandle[]{end,pulse,changed};
                while(!parent.HasExited && elapsed.ElapsedMilliseconds<3500){
                    int reason=WaitHandle.WaitAny(signals,200);
                    if(reason==0)break;
                    if(reason==1)elapsed.Restart();
                    if(reason==2&&modified&&exact){
                        if(!Win.Install(true,paw.WaitOne(0)))return 2;
                        started.Set();
                    }
                }
                ok=true;
            }
        }catch{ok=false;}
        finally{if(modified)restored=Win.Restore();}
        return ok&&restored?0:3;
    }
}

// A click-through topmost window, as small as the current pose. It never takes focus.
class Layer : NativeWindow, IDisposable {
    [StructLayout(LayoutKind.Sequential)] struct Header{
        public int size,width,height;public ushort planes,bits;public int compression,bytes,x,y,used,important;
    }
    [StructLayout(LayoutKind.Sequential,Pack=1)]struct Blend{public byte op,flags,opacity,alpha;}
    [DllImport("gdi32.dll")]static extern IntPtr CreateCompatibleDC(IntPtr dc);
    [DllImport("gdi32.dll")]static extern bool DeleteDC(IntPtr dc);
    [DllImport("gdi32.dll")]static extern IntPtr SelectObject(IntPtr dc,IntPtr bitmap);
    [DllImport("gdi32.dll")]static extern IntPtr CreateDIBSection(IntPtr dc,ref Header info,uint usage,out IntPtr bits,IntPtr section,uint offset);
    [DllImport("user32.dll",SetLastError=true)]static extern bool UpdateLayeredWindow(IntPtr win,IntPtr dst,ref Point point,ref Size dims,IntPtr dc,ref Point src,uint key,ref Blend blend,uint flags);
    [DllImport("user32.dll")]static extern bool ShowWindow(IntPtr win,int command);
    [DllImport("user32.dll")]static extern bool SetWindowPos(IntPtr win,IntPtr z,int x,int y,int w,int h,uint flags);
    IntPtr dc,bits,bmp,old;
    int n;
    bool visible;
    protected Point Origin;
    public Layer(bool interactive=false){
        CreateHandle(new CreateParams{Caption="PawCoup · surface",Style=unchecked((int)0x80000000),ExStyle=interactive?0x08080088:0x080800A8,ClassStyle=interactive?8:0});
        dc=CreateCompatibleDC(IntPtr.Zero);
        if(dc==IntPtr.Zero)throw new Win32Exception();
    }
    void ReleaseBitmap(){
        if(bmp!=IntPtr.Zero){SelectObject(dc,old);Win.DeleteObject(bmp);bmp=IntPtr.Zero;n=0;}
    }
    protected unsafe bool Opaque(int x,int y){
        return (uint)x<(uint)n&&(uint)y<(uint)n&&((byte*)bits)[4*(y*n+x)+3]>32;
    }
    public unsafe void Present(IntPtr data,int size,Point at){
        if(size!=n){
            ReleaseBitmap();
            var hdr=new Header{size=40,width=size,height=-size,bits=32,planes=1};
            bmp=CreateDIBSection(dc,ref hdr,0,out bits,IntPtr.Zero,0);
            if(bmp==IntPtr.Zero)throw new Win32Exception();
            old=SelectObject(dc,bmp);n=size;
        }
        Buffer.MemoryCopy(data.ToPointer(),bits.ToPointer(),n*n*4,n*n*4);
        var s=new Size(n,n);var origin=Point.Empty;var a=new Blend{opacity=255,alpha=1};
        if(!UpdateLayeredWindow(Handle,IntPtr.Zero,ref at,ref s,dc,ref origin,0,ref a,2))throw new Win32Exception();
        Origin=at;
        if(!visible){SetWindowPos(Handle,new IntPtr(-1),0,0,0,0,0x53);visible=true;}
    }
    public void Save(string path){
        using(var b=new Bitmap(n,n,n*4,PixelFormat.Format32bppPArgb,bits))b.Save(path,ImageFormat.Png);
    }
    public void Hide(){if(visible){ShowWindow(Handle,0);visible=false;}}
    protected override void WndProc(ref Message m){
        if(m.Msg==0x84){m.Result=new IntPtr(-1);return;}
        base.WndProc(ref m);
    }
    public void Dispose(){Hide();ReleaseBitmap();DeleteDC(dc);DestroyHandle();}
}
