using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Threading.Tasks;
using System.Windows.Forms;
sealed partial class PawCoupApp {
    // A deliberate brief live test. Does not move the user's cursor, send clicks to other apps or save settings.
    public async void VerifyDesktop(){
        var report=new System.Collections.Generic.List<string>();
        try {
            while(!ready&&time.ElapsedMilliseconds<14000)await Task.Delay(50);
            if(!ready)throw new Exception("initialization");
            await Task.Delay(200);
            coat="panda";volume=0;point=true;scale=100;Sync();
            var c=new Win.CursorInfo();c.size=System.Runtime.InteropServices.Marshal.SizeOf(c);
            Lookup();
            long until=time.ElapsedMilliseconds+6500;
            while(!Win.GetCursorInfo(ref c)||c.flags!=1||!cursors.ContainsKey(c.handle)){
                if(time.ElapsedMilliseconds>=until){
                    foreach(int id in new[]{32513,32515,32516,32642,32643,32644,32645,32646,32648,32651})
                        if(c.handle==Win.LoadCursor(IntPtr.Zero,(IntPtr)id))report.Add("Preserved role: "+id);
                    throw new Exception("No standard pointer under mouse; flags "+c.flags+", known "+cursors.Count+", null "+(c.handle==IntPtr.Zero));
                }
                await Task.Delay(50);
            }
            report.Add("Standard pointer detected before activation.");
            await core.ExecuteScriptAsync("document.getElementById('power').click()");
            until=time.ElapsedMilliseconds+1800;
            while(guard==null&&time.ElapsedMilliseconds<until)await Task.Delay(12);
            if(!enabled||guard==null)throw new Exception("Unable to start the desktop renderer");
            report.Add("Panel enabled. Guard started. Raw mouse registration: "+subscribed+"; recovery key: "+hotkey);
            int frame0=seq;var hwnd=Handle;
            ToTray();
            await Task.Delay(295);
            report.Add("Additional live frame requests while hidden: "+(seq-frame0)+"; window handle unchanged: "+(hwnd==Handle));
            if(seq-frame0<2||paused||Handle!=hwnd||waiting&&time.ElapsedMilliseconds-ack>160)throw new Exception("Presentation did not continue on a standard pointer");
            layer.Save(Path.Combine(evidence,"desktop-live.png"));
            Win.PostMessage(Handle,0x8002,IntPtr.Zero,IntPtr.Zero);
            await Task.Delay(100);
            if(enabled||guard!=null||subscribed||hotkey)throw new Exception("cleanup");
            report.Add("PASS live on/off via control panel and restore command. No persistent cursor settings.");
        }catch(Exception ex){report.Add("FAIL "+ex.Message);}
        finally{
            Stop();
            File.WriteAllLines(Path.Combine(evidence,"desktop-live.txt"),report);
            Close();
        }
    }
    internal static void RunLive(){
        using(var f=new PawCoupApp(false,false)){
            f.Opacity=0;f.ShowInTaskbar=false;f.saveOnClose=false;
            f.StartPosition=FormStartPosition.Manual;f.Location=new Point(-16300,-16300);
            f.Shown+=delegate{f.VerifyDesktop();};
            Application.Run(f);
        }
    }
}
class Probe {
    [STAThread]static int Main(string[] args){
        Win.SetProcessDpiAwarenessContext(new IntPtr(-4));
        if(args.Length==4&&args[0]=="--guard")return Guard.Run(args);
        if(args.Length!=1||args[0]!="--roundtrip")return 1;
        if(Process.GetProcessesByName("PawCoup").Length>0||Process.GetProcessesByName("PetCursor").Length>0)return 2;
        Application.EnableVisualStyles();PawCoupApp.RunLive();return 0;
    }
}
