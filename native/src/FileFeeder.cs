using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Win32;
using Microsoft.Win32.SafeHandles;

static class FileFeeder {
    const int MiB=1024*1024;
    const uint FO_DELETE=3;
    const ushort FOF_SILENT=4,FOF_NOCONFIRMATION=16,FOF_ALLOWUNDO=64,
        FOF_NORECURSION=4096,FOF_NO_CONNECTED_ELEMENTS=8192,FOF_WANTNUKEWARNING=16384;
    const string Failure="回收未完成，请检查原位置和回收站";
    const string Unsafe="无法确认可还原，已拒绝投喂";
    static int busy;
    [StructLayout(LayoutKind.Sequential)] struct Operation {
        public IntPtr Owner;
        public uint Action;
        public IntPtr From,To;
        public ushort Flags;
        public int Aborted;
        public IntPtr Mappings,Title;
    }
    [StructLayout(LayoutKind.Sequential)] struct BinInfo {
        public uint Size;
        public long Bytes,Items;
    }
    [DllImport("shell32.dll")] static extern void DragAcceptFiles(IntPtr hwnd,bool accept);
    [DllImport("shell32.dll")] static extern bool DragQueryPoint(IntPtr drop,out Point point);
    [DllImport("shell32.dll",CharSet=CharSet.Unicode)] static extern uint DragQueryFile(IntPtr drop,uint index,StringBuilder buffer,uint count);
    [DllImport("shell32.dll")] static extern void DragFinish(IntPtr drop);
    [DllImport("shell32.dll",ExactSpelling=true)] static extern int SHFileOperationW(ref Operation operation);
    [DllImport("shell32.dll",ExactSpelling=true,CharSet=CharSet.Unicode)] static extern int SHQueryRecycleBinW(string root,ref BinInfo info);
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode)] static extern bool GetVolumeNameForVolumeMountPoint(string root,StringBuilder guid,int size);
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode)] static extern SafeFileHandle CreateFile(string path,uint access,uint sharing,IntPtr security,uint mode,uint flags,IntPtr template);
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode)] static extern uint GetFinalPathNameByHandle(SafeFileHandle file,StringBuilder path,int size,uint flags);
    [DllImport("ole32.dll")] static extern int OleInitialize(IntPtr reserved);
    [DllImport("ole32.dll")] static extern void OleUninitialize();

    public static void Accept(IntPtr hwnd,bool enable){DragAcceptFiles(hwnd,enable);}
    public static bool DropInside(IntPtr drop,Func<Point,bool> hit){
        Point local;
        return DragQueryPoint(drop,out local)&&hit(local);
    }
    public static Task<string> FeedAsync(IntPtr drop,bool allowed){
        string[] paths;
        try{
            if(!allowed)return Task.FromResult("");
            uint count=DragQueryFile(drop,uint.MaxValue,null,0);
            if(count==0||count>5)return Task.FromResult("每次只吃 1 至 5 个普通文件");
            paths=new string[count];
            var buffer=new StringBuilder(260);
            for(uint i=0;i<count;i++){
                uint length=DragQueryFile(drop,i,null,0);
                if(length==0||length>=260||DragQueryFile(drop,i,buffer,260)!=length)
                    return Task.FromResult("文件路径过长或无效");
                paths[i]=buffer.ToString();
            }
        }catch{return Task.FromResult("无法读取拖入的文件");}
        finally{DragFinish(drop);}

        if(Interlocked.Exchange(ref busy,1)!=0)return Task.FromResult("请等上一份吃完");
        var done=new TaskCompletionSource<string>(TaskCreationOptions.RunContinuationsAsynchronously);
        try{
            var thread=new Thread(new ThreadStart(delegate{
                string result=Unsafe;
                try{
                    if(OleInitialize(IntPtr.Zero)>=0){
                        try{result=Recycle(paths);}finally{OleUninitialize();}
                    }
                }catch{result=Failure;}
                finally{Interlocked.Exchange(ref busy,0);done.TrySetResult(result);}
            }));
            thread.SetApartmentState(ApartmentState.STA);
            thread.Start();
        }catch{Interlocked.Exchange(ref busy,0);done.TrySetResult(Unsafe);}
        return done.Task;
    }

    static bool Regular(string path){
        if(path.Length<=3||path[1]!=':'||path[2]!='\\'||path.IndexOf(':',2)>=0||
            path.IndexOfAny(new[]{'*','?','/','\0'})>=0||Path.GetFullPath(path)!=path)return false;
        foreach(var suffix in new[]{".lnk",".url",".website",".pif",".scf",".appref-ms",".pawcoup.json"})
            if(path.EndsWith(suffix,StringComparison.OrdinalIgnoreCase))return false;
        foreach(var folder in new[]{Environment.SpecialFolder.Windows,Environment.SpecialFolder.ProgramFiles,
            Environment.SpecialFolder.ProgramFilesX86,Environment.SpecialFolder.CommonApplicationData,
            Environment.SpecialFolder.LocalApplicationData,Environment.SpecialFolder.ApplicationData}){
            string directory=Environment.GetFolderPath(folder);
            if(directory!=""&&path.StartsWith(directory+"\\",StringComparison.OrdinalIgnoreCase))return false;
        }
        string current=path.Substring(0,3);
        foreach(string part in path.Substring(3).Split('\\')){
            if(part.Length==0||part.EndsWith(".")||part.EndsWith(" ")||part.StartsWith("$")||
                part.Equals("System Volume Information",StringComparison.OrdinalIgnoreCase))return false;
            current=Path.Combine(current,part);
            FileAttributes attrs=File.GetAttributes(current);
            if((attrs&(FileAttributes.ReparsePoint|FileAttributes.System|FileAttributes.Offline))!=0)return false;
            if(current==path&&(attrs&(FileAttributes.Directory|FileAttributes.ReadOnly|FileAttributes.Device))!=0)return false;
        }
        // Ask for DELETE access without modifying the file, and reject short
        // aliases or redirected paths that would bypass the exclusions above.
        using(var handle=CreateFile(path,0x10080,7,IntPtr.Zero,3,0x00200000,IntPtr.Zero)){
            if(handle.IsInvalid)return false;
            var name=new StringBuilder(270);
            uint size=GetFinalPathNameByHandle(handle,name,name.Capacity,0);
            return size>0&&size<name.Capacity&&name.ToString().Equals(@"\\?\"+path,StringComparison.OrdinalIgnoreCase);
        }
    }
    static bool QueryBin(string root,out BinInfo info){
        info=new BinInfo{Size=(uint)Marshal.SizeOf(typeof(BinInfo))};
        return SHQueryRecycleBinW(root,ref info)==0&&info.Bytes>=0&&info.Items>=0;
    }
    static bool HasRoom(string root,long needed,BinInfo info){
        const string policy=@"Software\Microsoft\Windows\CurrentVersion\Policies\Explorer";
        const string bucket=@"Software\Microsoft\Windows\CurrentVersion\Explorer\BitBucket";
        var volume=new StringBuilder(64);
        if(!GetVolumeNameForVolumeMountPoint(root,volume,volume.Capacity))return false;
        string name=volume.ToString();
        if(!name.StartsWith(@"\\?\Volume{",StringComparison.OrdinalIgnoreCase))return false;
        long capacity;
        foreach(var hive in new[]{Registry.CurrentUser,Registry.LocalMachine}){
            using(var rules=hive.OpenSubKey(policy)){
                if(rules!=null&&(!Equals(rules.GetValue("NoRecycleFiles",0),0)||rules.GetValue("RecycleBinSize")!=null))return false;
            }
            using(var defaults=hive.OpenSubKey(bucket)){
                if(defaults!=null&&!Equals(defaults.GetValue("NukeOnDelete",0),0))return false;
            }
        }
        using(var settings=Registry.CurrentUser.OpenSubKey(bucket+@"\Volume\"+name.Substring(10).TrimEnd('\\'))){
            if(settings==null||!Equals(settings.GetValue("NukeOnDelete",0),0))return false;
            object max=settings.GetValue("MaxCapacity");
            if(!(max is int)||(int)max<=0)return false;
            capacity=(long)(int)max*MiB;
        }
        return capacity-info.Bytes>=needed+MiB;
    }
    static string Recycle(string[] paths){
        var unique=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        long total=0;
        string root=Path.GetPathRoot(paths[0]);
        if(root.Length!=3||root[1]!=':'||root[2]!='\\')return Unsafe;
        var drive=new DriveInfo(root);
        if(drive.DriveType!=DriveType.Fixed||drive.DriveFormat!="NTFS")return Unsafe;
        foreach(string path in paths){
            if(!path.StartsWith(root,StringComparison.OrdinalIgnoreCase)||!unique.Add(path)||!Regular(path))
                return "仅接受同盘普通文件，拒绝目录、快捷方式和受保护文件";
            total=checked(total+new FileInfo(path).Length);
            if(total>32*MiB)return "一次最多投喂 32 MiB";
        }
        // Keep a metadata handle to each actual file across the shell call.
        // A change in global bin counters alone might belong to another app.
        var sources=new List<SafeFileHandle>();
        try{
            foreach(string path in paths){
                var file=CreateFile(path,0x80,7,IntPtr.Zero,3,0x00200000,IntPtr.Zero);
                sources.Add(file);
                if(file.IsInvalid)return Unsafe;
            }
            return MoveToBin(paths,root,total,sources);
        }finally{foreach(var file in sources)file.Dispose();}
    }
    static string MoveToBin(string[] paths,string root,long total,List<SafeFileHandle> sources){
        BinInfo before,after;
        if(!QueryBin(root,out before)||!HasRoom(root,total,before))return Unsafe;
        // SHFileOperation expects a Unicode MULTI_SZ, including a second NUL.
        var op=new Operation{Action=FO_DELETE,
            Flags=FOF_ALLOWUNDO|FOF_NOCONFIRMATION|FOF_SILENT|FOF_NORECURSION|FOF_NO_CONNECTED_ELEMENTS|FOF_WANTNUKEWARNING};
        op.From=Marshal.StringToHGlobalUni(string.Join("\0",paths)+"\0\0");
        try{
            IntPtr guard=SetWindowsHookEx(5,BlockDialog,IntPtr.Zero,GetCurrentThreadId());
            if(guard==IntPtr.Zero)return Unsafe;
            try{if(SHFileOperationW(ref op)!=0||op.Aborted!=0)return Failure;}
            finally{UnhookWindowsHookEx(guard);}
        }finally{Marshal.FreeHGlobal(op.From);}
        if(!QueryBin(root,out after)||after.Items-before.Items<paths.Length||after.Bytes-before.Bytes<total)return Failure;
        var moved=new StringBuilder(512);
        foreach(var source in sources){
            uint n=GetFinalPathNameByHandle(source,moved,moved.Capacity,0);
            if(n==0||n>=moved.Capacity||!moved.ToString().StartsWith(
                    @"\\?\"+root+@"$Recycle.Bin\",StringComparison.OrdinalIgnoreCase))return Failure;
        }
        foreach(string path in paths)if(File.Exists(path))return Failure;
        return null;
    }
    // WANTNUKEWARNING may override NOCONFIRMATION. Veto dialogs only on
    // this operation's private STA so it cannot approve a permanent fallback.
    delegate IntPtr DialogGuard(int code,IntPtr window,IntPtr data);
    [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
    [DllImport("user32.dll")] static extern IntPtr SetWindowsHookEx(int type,DialogGuard callback,IntPtr module,uint thread);
    [DllImport("user32.dll")] static extern bool UnhookWindowsHookEx(IntPtr guard);
    [DllImport("user32.dll")] static extern IntPtr CallNextHookEx(IntPtr hook,int code,IntPtr window,IntPtr data);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr window,StringBuilder name,int capacity);
    static readonly DialogGuard BlockDialog=delegate(int code,IntPtr window,IntPtr data){
        if(code==3){ // HCBT_CREATEWND
            var name=new StringBuilder(64);
            if(GetClassName(window,name,name.Capacity)==0||name.ToString()=="#32770")return (IntPtr)1;
        }
        return CallNextHookEx(IntPtr.Zero,code,window,data);
    };
}
