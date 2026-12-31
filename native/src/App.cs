using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Globalization;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Win32;

sealed partial class PawCoupApp : Form {
    static readonly string root=AppDomain.CurrentDomain.BaseDirectory;
    static readonly string data=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"PawCoupLocal");
    static readonly string optionsPath=Path.Combine(data,"config.ini");
    static readonly string prefs=Path.Combine(data,"settings.txt");
    static readonly string evidence=Path.Combine(root,"tests","out");
    const string title="PawCoup · 桌面光标";
    const string keyName=@"Software\Microsoft\Windows\CurrentVersion\Run";
    const string startupName="PawCoupLocal";
    const string statName="stats.txt",denyName="deny.txt",gestName="gestures.txt";
    static readonly string[] profileNames={"work","daily","play"};
    static readonly string[] knownActions="idle walk run sit loading lieDown sleep wake pawLeft pawRight pawBoth stretch roll voice signature reaction affection spinFall".Split(' ');
    const int cap=896;
    readonly WebView2 view=new WebView2();
    // Request the next active frame inside one 15.6 ms Windows timer
    // quantum. Do not raise the global system timer resolution.
    const int MotionTick=15;
    readonly Timer ticks=new Timer{Interval=MotionTick};
    readonly Stopwatch time=Stopwatch.StartNew();
    readonly NotifyIcon tray=new NotifyIcon();
    readonly bool check, auto;
    CoreWebView2 core;
    CoreWebView2SharedBuffer shared;
    Guard guard;
    Task releasing=Task.FromResult(0);
    bool locked,suspended,recovering,guardFailed;
    bool SessionPaused{get{return locked||suspended;}}
    Layer layer;
    PetWorld world;
    PetEntity drawingPet;
    readonly ToolStripMenuItem modeMenu=new ToolStripMenuItem("运行模式");
    void ChangeMode(string next){
        if(!ready||check||closing||recovering||(next!="cursor"&&next!="pet"&&next!="hybrid"))return;
        if(mode!=next){
            // A mode change should not destroy a still-visible companion,
            // restart its timers, or count an extra session.
            if(enabled&&WithCursor!=(next!="pet")){
                if(WithCursor){StopCursor();Post("hide");}
                else if(!TakeCursor()){Sync();return;}
                screen=IntPtr.Zero;Lookup();ack=time.ElapsedMilliseconds;
                edges=wheel=oldButtons=oldVolume=0;lastLeftAt=midAt=0;
                state=action="";paused=false;
            }
            mode=next;
            if(enabled){
                if(WithPets)StartPets();else StopPets();
                ticks.Interval=MotionTick;
            }
            WriteSettings();
        }
        ControlChange(true);
    }
    void StartPets(){
        if(world!=null)return;
        world=new PetWorld(roster);
        world.Context=PetMenu;
        world.Feed=FeedDrop;world.AcceptFiles(FileFeed);
        world.Interacted=p=>Bump("petHits_"+p.Coat);
        ApplyPetSettings();RegisterPetHotkey();UpdateVisibility();
    }
    readonly ToolStripMenuItem toyMenu=new ToolStripMenuItem();
    readonly ToolStripMenuItem snackMenu=new ToolStripMenuItem("投喂零食");
    bool CanPlay {get{return world!=null&&PetsVisible&&!SessionPaused&&!muted&&enabled;}}
    async void FeedDrop(PetEntity pet,IntPtr drop,bool inside){
        var owner=world;
        bool allowed=inside&&CanPlay&&FileFeed&&owner.CanFeed(pet);
        try{
            string error=await FileFeeder.FeedAsync(drop,allowed);
            if(closing||!allowed)return;
            string text=error??"真香！已放入回收站 · 可以还原";
            if(world==owner&&world.FindPet(pet.Id)==pet){
                world.Notify(pet,text,4000);
                if(error==null)world.Command(pet,"snack");
            }
            Post("note "+text);
        }catch{
            if(!closing)Post("note 投喂失败，请检查原位置与回收站。");
        }
    }
    void Toy(){
        if(!CanPlay)return;
        if(drawingPet!=null&&drawingPet.Id==0){drawingPet=null;waiting=false;}
        world.ToggleYarn();SendPetTools();
    }
    void UpdateVisibility(){
        if(world!=null&&(!PetsVisible||SessionPaused||muted)){
            world.Pause();
            if(drawingPet!=null){drawingPet=null;waiting=false;}
        }
        if(!WithCursor)ticks.Interval=PetsVisible?MotionTick:150;
    }
    void RecallPets(){
        if(world==null)return;
        if(!PetsVisible)TogglePets();
        world.Recall(Screen.FromPoint(Cursor.Position).WorkingArea);
    }
    ContextMenuStrip petMenu;
    void PetMenu(PetEntity p){
        var owner=world;
        if(owner==null||!PetsVisible)return;
        if(petMenu!=null)petMenu.Close();
        var menu=new ContextMenuStrip();
        petMenu=menu;
        menu.Closed+=delegate{
            if(petMenu==menu)petMenu=null;
            if(!closing)BeginInvoke(new Action(menu.Dispose));
        };
        var species=new ToolStripMenuItem("切换伙伴 · "+labels[p.Coat][1]);
        foreach(string id in allCoats){
            var item=new ToolStripMenuItem(labels[id][1],null,delegate{
                if(owner==world)ChangeRoster("petCoat",p.Id,id);
            });
            item.Checked=id==p.Coat;species.DropDownItems.Add(item);
        }
        menu.Items.Add(species);
        string[] list={"signature","reaction","affection","roll","sleep"};
        for(int i=0;i<list.Length;i++){
            string key=list[i];
            menu.Items.Add(i<3?labels[p.Coat][i+2]:i==3?"团身前滚翻":"睡一会儿",null,
                delegate{if(owner==world)owner.Command(p,key);});
        }
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("投喂零食",null,delegate{if(owner==world&&CanPlay)owner.Command(p,"snack");});
        menu.Items.Add(owner.HasYarn?"收回毛线球":"放出毛线球",null,delegate{Toy();});
        menu.Items.Add("跳到任务栏",null,delegate{if(owner==world)owner.Command(p,"floor");});
        menu.Items.Add("随机跳上窗口",null,delegate{if(owner==world)owner.Command(p,"window");}).Enabled=PerchEnabled&&p.Perch;
        bool perchWasOn=PerchEnabled;
        menu.Items.Add(new ToolStripMenuItem("允许爬窗口",null,delegate{
            if(!PerchEnabled)TogglePerch();
            if(owner==world)ChangeRoster("petPerch",p.Id,p.Perch&&PerchEnabled&&perchWasOn?"0":"1");
        }){Checked=PerchEnabled&&p.Perch});
        menu.Items.Add("添加一位伙伴",null,delegate{
            string next=allCoats.FirstOrDefault(id=>roster.All(slot=>slot.Coat!=id))??coat;
            if(owner==world)ChangeRoster("petAdd",0,next);
        }).Enabled=roster.Count<4;
        menu.Items.Add("送走这只伙伴",null,delegate{
            if(owner==world)ChangeRoster("petRemove",p.Id,"");
        }).Enabled=roster.Count>1;
        menu.Items.Add("外观工坊",null,delegate{BringBack();Post("petAtelier "+p.Coat);});
        menu.Items.Add("切回光标模式",null,delegate{ChangeMode("cursor");});
        menu.Items.Add("隐藏桌宠",null,delegate{TogglePets();});
        menu.Show(Cursor.Position);
    }
    void StopPets(){
        if(world==null)return;
        UnregisterPetHotkey();
        if(petMenu!=null)petMenu.Close();
        if(drawingPet!=null){waiting=false;drawingPet=null;}
        world.Dispose();world=null;Post("resetPets");
    }
    // One writer owns the whole buffer until its matching reply is consumed.
    // The cursor gets first refusal each tick. Drain due companions between ticks.
    bool cursorDue;
    void PumpPets(){
        if(world==null||!PetsVisible||waiting||!enabled||SessionPaused||muted||closing||!releasing.IsCompleted)return;
        drawingPet=world.Next();
        if(drawingPet==null)return;
        waiting=true;expected=++seq;
        Post(world.Request(drawingPet,expected));
    }
    void PetFrame(string[] fields){
        if(!waiting||drawingPet==null||fields.Length!=7||int.Parse(fields[1])!=expected||
           int.Parse(fields[2])!=drawingPet.Id)return;
        var pet=drawingPet;drawingPet=null;waiting=false;ack=time.ElapsedMilliseconds;
        if(world==null||!PetsVisible||SessionPaused||muted)return;
        int size=int.Parse(fields[5]);
        if(size<1||size>cap)throw new InvalidDataException("桌宠帧尺寸异常。");
        pet.State=fields[6];
        pet.Layer.Present(shared.Buffer,size,new Point(int.Parse(fields[3]),int.Parse(fields[4])));
        if(cursorDue&&WithCursor)Tick();else PumpPets();
    }
    bool ready,enabled,waiting,paused,closing,hotkey,point=true,subscribed;
    bool saveOnClose=true;
    int scale=100,volume=0,wheel,edges,oldButtons,oldVolume,seq,expected;
    bool muted,sessionReg;
    string[] deny=new string[0];
    long denyStamp,lastLeftAt,lastNow,activeMs,statStamp;
    int dblX=-9999,dblY=-9999;
    string baseProfile="daily";
    readonly Dictionary<string,string> rules=new Dictionary<string,string>{{"xb1","spinFall"},{"xb2","voice"},{"double","signature"}};
    long midAt;int midX,midY;bool midDone;
    bool recording;long recordStart,recordPrev;int[] recordSrc;
    readonly List<int[]> recordFrames=new List<int[]>();
    readonly List<int> recordDelay=new List<int>();
    ToolStripMenuItem[] profileItems;
    long ack,hiddenAt;
    string coat="",action="",state="";
    Rectangle bounds;
    IntPtr screen;
    double dpi=1;
    ToolStripMenuItem toggle;
    readonly Dictionary<IntPtr,int> cursors=new Dictionary<IntPtr,int>();
    readonly Dictionary<string,int> stats=new Dictionary<string,int>();
    readonly HashSet<string> observed=new HashSet<string>();
    readonly List<string> messages=new List<string>();
    int count;
    string[] allCoats=new string[0];
    readonly HashSet<string> staticCoats=new HashSet<string>();
    readonly Dictionary<string,int[]> captures=new Dictionary<string,int[]>();
    public int Result=1;
    PawCoupApp(bool test,bool start){
        check=test;auto=start;
        Text=title;StartPosition=FormStartPosition.CenterScreen;
        BackColor=Color.FromArgb(234,234,234);
        Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        AutoScaleMode=AutoScaleMode.None;
        using(var g=CreateGraphics()){
            float ratio=g.DpiX/96f;
            var work=Screen.FromControl(this).WorkingArea;
            MinimumSize=new Size(Math.Min(work.Width,(int)(720*ratio)),Math.Min(work.Height,(int)(556*ratio)));
            ClientSize=new Size(Math.Min(work.Width-24,(int)(930*ratio)),Math.Min(work.Height-60,(int)(650*ratio)));
        }
        if(test||start){Opacity=0;ShowInTaskbar=!test;}
        if(test){StartPosition=FormStartPosition.Manual;Location=new Point(-16300,-16300);}
        Directory.CreateDirectory(data);
        if(!test){ReadSettings();ReadStats();}else Directory.CreateDirectory(evidence);
        view.Dock=DockStyle.Fill;view.DefaultBackgroundColor=BackColor;Controls.Add(view);
        if(!test)SetupTray();
        ticks.Tick+=delegate{try{Tick();}catch(Exception ex){Fault(ex);}};
        Shown+=async delegate{
            try{await LoadRenderer();}catch(Exception ex){Fault(ex);}
        };
        Resize+=delegate{if(WindowState==FormWindowState.Minimized&&ready&&!check)ToTray();};
        FormClosing+=delegate{closing=true;Stop();tray.Visible=false;
            try{releasing.GetAwaiter().GetResult();}catch{if(!check)Win.Restore();}if(!test){if(saveOnClose)WriteSettings();pendingStats.Wait();Result=0;}};
        FormClosed+=delegate{
            tray.Dispose();ticks.Dispose();if(layer!=null)layer.Dispose();
            if(shared!=null)shared.Dispose();view.Dispose();
        };
    }
    string StartupLine{get{return "\""+Application.ExecutablePath+"\" --start";}}
    bool Startup{
        get{using(var key=Registry.CurrentUser.OpenSubKey(keyName))return key!=null&&(key.GetValue(startupName) as string)==StartupLine;}
        set{
            using(var key=Registry.CurrentUser.CreateSubKey(keyName)){
                string old=key.GetValue(startupName) as string;
                if(old!=null&&old!=StartupLine)throw new Exception("已有其他路径的启动项，未覆盖。");
                if(value)key.SetValue(startupName,StartupLine);else key.DeleteValue(startupName,false);
            }
        }
    }
    // --- interaction stats: local only, best-effort, atomic writes ---
    static string StatPath(){return Path.Combine(data,statName);}
    // Normalize legacy gesture IDs once when importing local preferences.
    static string ActionName(string value){
        if(value.Equals("purr360",StringComparison.OrdinalIgnoreCase))return "signature";
        if(value.Equals("meow",StringComparison.OrdinalIgnoreCase))return "voice";
        return value;
    }
    void ReadStats(){
        try{
            foreach(string line in File.ReadAllLines(StatPath())){
                string[] kv=line.Trim().Split(' ');
                int v;
                if(kv.Length!=2||!int.TryParse(kv[1],out v))continue;
                if(kv[0].StartsWith("pose_",StringComparison.Ordinal))Bump("pose_"+ActionName(kv[0].Substring(5)),v);
                else stats[kv[0]]=v;
            }
        }catch(FileNotFoundException){}
        catch{unreadableStats=true;configWarning="无法读取互动足迹，原文件不会被覆盖。";}
    }
    Task pendingStats=Task.FromResult(0);
    bool unreadableStats;
    void WriteStats(){
        if(check||!saveOnClose||unreadableStats)return;
        var sb=new StringBuilder();
        foreach(var kv in stats)sb.Append(kv.Key).Append(' ').Append(kv.Value).Append("\r\n");
        string snapshot=sb.ToString();
        pendingStats=pendingStats.ContinueWith(delegate(Task previous){
            try{AppConfig.AtomicWrite(StatPath(),snapshot);}
            catch(IOException){}catch(UnauthorizedAccessException){}
        },TaskScheduler.Default);
    }
    void Bump(string key,int n=1){
        int v;stats.TryGetValue(key,out v);
        stats[key]=(int)Math.Min(int.MaxValue,(long)v+n);
    }
    string JsonStats(){
        var poses=new StringBuilder();
        foreach(string name in knownActions)
            if(observed.Contains(name)||stats.ContainsKey("pose_"+name))poses.Append(poses.Length==0?"":",").Append(name);
        int days,sessions,mins,wheels,clicks,picks,gifs;
        stats.TryGetValue("days",out days);stats.TryGetValue("sessions",out sessions);
        stats.TryGetValue("activeMin",out mins);stats.TryGetValue("wheel",out wheels);stats.TryGetValue("clicks",out clicks);
        stats.TryGetValue("picks",out picks);stats.TryGetValue("gifs",out gifs);
        mins+=(int)(activeMs/60000);
        return string.Format(CultureInfo.InvariantCulture,
            "{{\"days\":{0},\"sessions\":{1},\"activeMin\":{2},\"clicks\":{3},\"wheel\":{4},\"picks\":{5},\"gifs\":{6},\"poses\":\"{7}\",{8}}}",
            days,sessions,mins,clicks,wheels,picks,gifs,poses,GrowthJson());
    }
    // --- quiet-time backoff: full screen games, presentations, lock screen, user deny list ---
    static string DenyPath(){return Path.Combine(data,denyName);}
    static string ProcessLabel(string value){
        string name=value.Trim().ToLowerInvariant();
        return name.EndsWith(".exe",StringComparison.Ordinal)?name.Substring(0,name.Length-4):name;
    }
    void LoadDeny(){
        try{deny=File.ReadAllLines(DenyPath()).Select(ProcessLabel).Where(ValidProcess).Distinct().ToArray();}
        catch{deny=new string[0];}
    }
    // --- gesture rules: gesture=action lines, user-editable, hot-reloadable ---
    static string GestPath(){return Path.Combine(data,gestName);}
    void LoadGestures(){
        rules["xb1"]="spinFall";rules["xb2"]="voice";rules["double"]="signature";
        try{
            foreach(string line in File.ReadAllLines(GestPath())){
                var kv=line.Split('=');
                if(kv.Length!=2)continue;
                string key=kv[0].Trim().ToLowerInvariant();
                string name=kv[1].Trim().Equals("none",StringComparison.OrdinalIgnoreCase)?"none":knownActions.FirstOrDefault(x=>x.Equals(ActionName(kv[1].Trim()),StringComparison.OrdinalIgnoreCase));
                if(rules.ContainsKey(key)&&name!=null)rules[key]=name;
            }
        }catch{}
    }
    void SetMuted(bool on){
        if(muted==on)return;
        muted=on;ResetStatus();
        // Hiding only the drawing layer would leave the application's almost invisible cursor in place.
        if(on){if(world!=null)world.Pause();if(petMenu!=null)petMenu.Close();rewards.Clear();ReleaseGuard();Post("hide");Bump("backoff");}
        else Bump("backoff_end");
    }
    void CheckQuiet(){
        int q;
        bool want=Win.SHQueryUserNotificationState(out q)==0&&
            (q==Win.QUNS_RUNNING_D3D_FULL_SCREEN||q==Win.QUNS_PRESENTATION_MODE);
        string proc=want?"":ProcessLabel(Win.ForegroundProcess());
        SetMuted(want||deny.Contains(proc));
        if(muted)lastProcess=null;
        else if(!tray.ContextMenuStrip.Visible)CheckAutoProfile(proc);
    }
    void SetupTray(){
        tray.Icon=Icon;tray.Text="PawCoup · 双击打开";
        var menu=new ContextMenuStrip();
        menu.Items.Add("打开控制台",null,delegate{BringBack();});
        toggle=new ToolStripMenuItem("启用系统光标",null,delegate{ControlChange(!enabled);});
        menu.Items.Add(toggle);
        foreach(string id in new[]{"cursor","pet","hybrid"}){
            var choice=new ToolStripMenuItem(id=="cursor"?"光标跟随":id=="pet"?"独立桌宠":"混合双开",null,delegate{ChangeMode(id);});
            choice.Tag=id;modeMenu.DropDownItems.Add(choice);
        }
        menu.Items.Add(modeMenu);
        toyMenu.Click+=delegate{Toy();};
        snackMenu.Click+=delegate{if(CanPlay)world.Perform("snack");};
        menu.Items.Add(toyMenu);menu.Items.Add(snackMenu);
        menu.Opening+=delegate{
            toyMenu.Enabled=snackMenu.Enabled=CanPlay;
            toyMenu.Text=world!=null&&world.HasYarn?"收回毛线球":"放出毛线球";
        };
        menu.Items.Add("打开离线网站",null,delegate{Open("play");});
        menu.Items.Add(partners);menu.Items.Add(performancesMenu);
        var conf=new ToolStripMenuItem("配置");
        profileItems=new ToolStripMenuItem[]{
            new ToolStripMenuItem("工作",null,delegate{ApplyProfile("work");}),
            new ToolStripMenuItem("日常",null,delegate{ApplyProfile("daily");}),
            new ToolStripMenuItem("摸鱼",null,delegate{ApplyProfile("play");})
        };
        foreach(var item in profileItems)conf.DropDownItems.Add(item);
        UpdateProfileChecks();
        menu.Items.Add(conf);
        breakMenu.DropDownItems.Add("重新计时",null,delegate{ResetBreak(false);});
        breakMenu.DropDownItems.Add("跳过本次",null,delegate{ResetBreak(true);});
        menu.Items.Add(breakMenu);BreakStatus(true);
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("恢复并退出",null,delegate{Close();});
        tray.ContextMenuStrip=menu;tray.DoubleClick+=delegate{BringBack();};tray.Visible=true;
    }
    void ToTray(){
        if(!ready)return;
        Post("tray");Hide();
    }
    void BringBack(){
        if(check)return;
        Opacity=1;Show();WindowState=FormWindowState.Normal;
        Activate();Win.SetForegroundWindow(Handle);Post("show");
    }
    void Open(string part){
        if(part=="restore"){RestoreNow();return;}
        if(part=="tray"){ToTray();return;}
        if(part=="record"){ToggleRecord();return;}
        if(part=="files"){
            if(!staticCoats.Contains(coat)){Post("note 当前伙伴支持实时光标，尚未导出静态指针。");return;}
            string folder=Path.Combine(root,"cursors");
            if(!Directory.Exists(folder)){Post("note 未找到静态指针目录。");return;}
            Process.Start("explorer.exe","\""+folder+"\"");return;
        }
        if(part!="rig"&&part!="sheet"&&part!="play"&&part!="album")return;
        var filename=part=="album"?"Expressions.html":part=="rig"?"Mechanism.html":part=="sheet"?"Sprite sheet.html":"Play.html";
        Process.Start(new ProcessStartInfo(Path.Combine(root,"shortcuts",filename)){UseShellExecute=true});
    }
    void ToggleRecord(){
        if(recording){FinishRecord();return;}
        if(!enabled||!WithCursor){Post("note 请先启用系统光标再录制。");return;}
        recording=true;recordStart=recordPrev=time.ElapsedMilliseconds;
        recordFrames.Clear();recordDelay.Clear();
        Post("note 开始录制，约 3 秒后自动保存到「图片\\PawCoup」。");
    }
    void FinishRecord(){
        recording=false;
        if(recordFrames.Count<3){recordFrames.Clear();recordDelay.Clear();Post("note 录制帧太少，未保存。");return;}
        try{
            string dir=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyPictures),"PawCoup");
            Directory.CreateDirectory(dir);
            string path=Path.Combine(dir,"pawcoup-"+DateTime.Now.ToString("yyyyMMdd-HHmmss",CultureInfo.InvariantCulture)+".gif");
            using(var stream=File.Create(path))Gif.Write(stream,recordFrames,recordDelay);
            Bump("gifs");Post("note 已保存 "+recordFrames.Count+" 帧到 "+path);
        }catch(Exception ex){Post("note 录制保存失败："+ex.Message);}
        recordFrames.Clear();recordDelay.Clear();
    }
    void Pick(Point p){
        IntPtr dc=Win.GetDC(IntPtr.Zero);
        uint c=Win.GetPixel(dc,p.X,p.Y);
        Win.ReleaseDC(IntPtr.Zero,dc);
        if(c==0xFFFFFFFF){Post("note 取色失败。");return;}
        string hex=(c&0xFF).ToString("X2")+((c>>8)&0xFF).ToString("X2")+((c>>16)&0xFF).ToString("X2");
        recent.Insert(0,hex+","+DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss",CultureInfo.InvariantCulture));
        if(recent.Count>8)recent.RemoveAt(8);
        Bump("picks");CopyColor(hex);SendColors();
    }
    static string Script(string folder,string name){
        // Embed the same authored, offline engine used by the site, without importing its DOM bindings.
        string script=File.ReadAllText(Path.Combine(root,folder,name));
        if(script.IndexOf("</script",StringComparison.OrdinalIgnoreCase)>=0)
            throw new InvalidDataException("脚本含有意外的结束标签 "+name);
        return script;
    }
    static string Content(){
        string panel=File.ReadAllText(Path.Combine(root,"native","ui","panel.html"));
        string font=Convert.ToBase64String(File.ReadAllBytes(Path.Combine(root,"site","fonts","_Xms-HUzqDCFdgfMm4S9DQ.woff2")));
        return panel.Replace("{{FONT}}",font)
            .Replace("{{ATELIER_STYLE}}",File.ReadAllText(Path.Combine(root,"site","atelier.css")))
            .Replace("{{FORMS}}",Script("site\\engine","forms.js"))
            .Replace("{{CUSTOMIZE}}",Script("site\\engine","customize.js"))
            .Replace("{{ACCESSORIES}}",Script("site\\engine","accessories.js"))
            .Replace("{{PIXELS}}",Script("site\\engine","pixels.js"))
            .Replace("{{RIG}}",Script("site\\engine","rig.js"))
            .Replace("{{STRUCTURE}}",Script("site\\engine","structure.js"))
            .Replace("{{SCULPT}}",Script("site\\engine","sculpt.js"))
            .Replace("{{PAINT}}",Script("site\\engine","paint.js"))
            .Replace("{{MOTION}}",Script("site\\engine","motion.js"))
            .Replace("{{DESKTOP_PET}}",Script("site\\engine","desktop-pet.js"))
            .Replace("{{RENDERER}}",Script("native\\ui","renderer.js"));
    }
    bool exporting;
    async void ExportLook(string id,string encoded){
        if(exporting||!allCoats.Contains(id)||encoded.Length>24576)return;
        exporting=true;
        try{
            // The embedded workshop serializes the same validated data as
            // the offline page. Only the user may choose an output path.
            string json=Uri.UnescapeDataString(encoded);
            if(Encoding.UTF8.GetByteCount(json)>8192||!json.StartsWith("{")||!json.EndsWith("}"))
                throw new InvalidDataException("外观包无效或超过 8 KiB。");
            using(var save=new SaveFileDialog{
                Title="导出伙伴外观",DefaultExt="pawcoup.json",AddExtension=true,
                Filter="PawCoup 外观包 (*.pawcoup.json)|*.pawcoup.json",
                FileName=id+".pawcoup.json",OverwritePrompt=true,RestoreDirectory=true}){
                if(save.ShowDialog(this)!=DialogResult.OK||closing)return;
                string path=save.FileName;
                if(!path.EndsWith(".pawcoup.json",StringComparison.OrdinalIgnoreCase))
                    throw new InvalidDataException("请使用 .pawcoup.json 文件名。");
                await Task.Run(()=>File.WriteAllText(path,json,new UTF8Encoding(false)));
                Post("note 外观包已导出。");
            }
        }catch(Exception ex){Post("note 外观包未保存 · "+ex.Message);}
        finally{exporting=false;}
    }
    async Task LoadRenderer(){
        string html=Content();
        var options=new CoreWebView2EnvironmentOptions("--autoplay-policy=no-user-gesture-required");
        var env=await CoreWebView2Environment.CreateAsync(null,Path.Combine(data,check?"TestWeb":"Web"),options);
        if(closing)return;
        await view.EnsureCoreWebView2Async(env);
        if(closing)return;
        core=view.CoreWebView2;
        core.Settings.AreDevToolsEnabled=false;core.Settings.AreDefaultContextMenusEnabled=false;
        core.Settings.IsZoomControlEnabled=false;core.Settings.AreBrowserAcceleratorKeysEnabled=false;
        core.Settings.AreHostObjectsAllowed=false;core.Settings.AreDefaultScriptDialogsEnabled=false;
        core.NavigationStarting+=(s,e)=>{if(e.Uri!="about:blank"&&!e.Uri.StartsWith("data:text/html"))e.Cancel=true;};
        core.NewWindowRequested+=(s,e)=>{e.Handled=true;};
        core.PermissionRequested+=(s,e)=>{e.State=CoreWebView2PermissionState.Deny;};
        core.ProcessFailed+=(s,e)=>{if(!closing)Fault(new Exception("WebView2 "+e.ProcessFailedKind));};
        core.WebMessageReceived+=(s,e)=>{
            if(closing)return;
            try{MessageFromPage(e.TryGetWebMessageAsString());}catch(Exception ex){Fault(ex);}
        };
        shared=env.CreateSharedBuffer((ulong)(cap*cap*4));
        core.NavigateToString(html);
        ticks.Start();
    }
    void Post(string text){if(core!=null&&!closing)core.PostWebMessageAsString(text);}
    void Sync(){
        if(!ready||closing)return;
        core.PostWebMessageAsJson(string.Format(CultureInfo.InvariantCulture,
            "{{\"coat\":\"{0}\",\"scale\":{1},\"point\":{2},\"volume\":{3},\"active\":{4},\"startup\":{5},\"idleStyle\":\"{6}\",\"deterministic\":{7},\"pointStyle\":\"{8}\",\"mode\":\"{9}\"}}",
            coat,scale,point?"true":"false",volume,enabled?"true":"false",(!check&&Startup)?"true":"false",
            IdleStyle,check?"true":"false",PointStyle,mode));
        foreach(ToolStripMenuItem item in modeMenu.DropDownItems)item.Checked=(string)item.Tag==mode;
        if(!check)SendPetSettings();
        if(toggle!=null)toggle.Text=WithPets?(enabled?"停止陪伴":"启动陪伴"):(enabled?"恢复系统光标":"启用系统光标");
    }
    void MessageFromPage(string text){
        string[] p=text.Split(' ');
        if(p[0]=="loaded"){
            if(p.Length!=2||allCoats.Length!=0)throw new InvalidDataException("角色注册消息无效。");
            var ids=p[1].Split(',');
            if(ids.Any(id=>!ValidId(id))||ids.Distinct(StringComparer.Ordinal).Count()!=ids.Length)
                throw new InvalidDataException("角色 ID 为空、重复或含有非法字符。");
            allCoats=ids;
            if(!allCoats.Contains(coat))coat=ids[0];
            ReadRoster();
            return;
        }
        if(p[0]=="partners"){
            if(allCoats.Length==0||labels.Count!=0)throw new InvalidDataException("角色注册顺序无效。");
            BuildPartners(p);
            core.PostSharedBufferToScript(shared,CoreWebView2SharedBufferAccess.ReadWrite,"{}");
            return;
        }
        if(p[0]=="ready"){
            if(ready||labels.Count==0||labels.Count!=allCoats.Length)throw new InvalidDataException("角色尚未完成注册。");
            ready=true;layer=new Layer();Sync();NotifyHotkey();BreakStatus(true);
            if(!check){
                freeCreate=Option("freeCreate","0")=="1";
                EvaluateGrowth(false);SendUnlocks();
            }
            if(!check)foreach(string id in allCoats){
                string saved=Option("look."+id,"");
                if(saved!="")Post("look "+id+" "+saved);
            }
            if(configWarning!=null)Post("note "+configWarning);
            if(check){BeginInvoke(new Action(BeginTest));}
            else ticks.Interval=100;
            if(!check&&auto){ControlChange(true);if(enabled)ToTray();else BringBack();}
            return;
        }
        if(p[0]=="error")throw new Exception(text);
        if(p[0]=="frame"){Frame(p);PumpPets();return;}
        if(p[0]=="framePet"){PetFrame(p);return;}
        if(p[0]=="mode"&&p.Length==2){ChangeMode(p[1]);return;}
        if(check||!ready)return;
        if(text=="on"||text=="off"){ControlChange(text=="on");return;}
        if(text=="stats"){EvaluateGrowth(enabled&&!muted&&!SessionPaused);Post("stats "+JsonStats());return;}
        if(text=="combo"){if(enabled&&!muted&&!SessionPaused)Bump("comboCount");return;}
        if(p[0]=="freeCreate"&&p.Length==2){
            options["freeCreate"]=p[1]=="1"?"1":"0";
            try{SaveOptions();freeCreate=options["freeCreate"]=="1";}
            catch(Exception e){Post("note 自由创作设置未保存。"+e.Message);}
            SendUnlocks();return;
        }
        if(p[0]=="reload"){LoadDeny();Post("note 已重载 "+deny.Length+" 条退避规则。");return;}
        if(p[0]=="invalidLook"){Post("note 外观配方无效，已使用默认外观。");return;}
        if(p[0]=="exportLook"&&p.Length==3){
            // Show modal UI only after the WebView2 callback has unwound.
            BeginInvoke(new Action(()=>{if(!closing)ExportLook(p[1],p[2]);}));return;
        }
        if(p[0]=="saveLook"){
            if(p.Length==4&&allCoats.Contains(p[1])&&p[2].Length<=24576&&p[2].IndexOfAny(new[]{'\r','\n'})<0){
                if(Option("look."+p[1],"")==p[2])return;
                options["look."+p[1]]=p[2];WriteSettings();
                if(p[3].Contains("c"))Bump("customTries");
                if(p[3].Contains("a"))Bump("dressTries");
                EvaluateGrowth(enabled&&!muted&&!SessionPaused);
            }
            return;
        }
        if(SettingsMessage(p))return;
        if(p.Length!=2)return;
        switch(p[0]){
            case "coat":SwitchCoat(p[1]);return;
            case "scale":scale=Math.Max(45,Math.Min(150,int.Parse(p[1])));break;
            case "volume":volume=Math.Max(0,Math.Min(100,int.Parse(p[1])));break;
            case "point":
                point=p[1]=="1";
                if(enabled&&WithCursor)ReleaseGuard();break;
            case "startup":try{Startup=p[1]=="1";}catch(Exception ex){Post("note "+ex.Message);}break;
            case "action":
                if(knownActions.Contains(p[1])){
                    if(!WithCursor&&world!=null)world.Perform(p[1]);else action=p[1];
                }
                return;
            case "open":Open(p[1]);return;
        }
        if(p[0]=="scale"||p[0]=="volume"||p[0]=="point")RememberManual();
        Sync();
    }
    void ControlChange(bool on){
        if(!ready||closing)return;
        try{if(on&&!enabled&&!recovering)StartActive();else if(!on)Stop();Sync();}
        catch(Exception e){Fault(e);}
    }
    bool TakeCursor(){
        if(guardFailed){Post("note 保护进程异常，请退出后重新打开 PawCoup。");return false;}
        if(check)return true;
        hotkey=Win.RegisterHotKey(Handle,hotkeyId,hotkeyModifiers,hotkeyVk);
        if(!hotkey){BringBack();Post("hotkeyConflict");return false;}
        subscribed=Win.RegisterMouse(Handle,true);
        if(subscribed)return true;
        Win.UnregisterHotKey(Handle,hotkeyId);hotkey=false;
        Post("note 鼠标输入初始化失败，系统光标未更改。");return false;
    }
    void StartActive(){
        if(WithCursor&&!TakeCursor())return;
        bounds=SystemInformation.VirtualScreen;
        screen=IntPtr.Zero;Lookup();ack=time.ElapsedMilliseconds;
        edges=wheel=oldButtons=oldVolume=0;lastLeftAt=0;activeMs=0;lastNow=time.ElapsedMilliseconds;statStamp=lastNow;
        if(!check){
            LoadDeny();LoadGestures();
            sessionReg=Win.WTSRegisterSessionNotification(Handle,0);
            if(!sessionReg)throw new Exception("无法接收锁屏通知，已取消启用。");
            TrackDay();Bump("sessions");stats["seen_"+coat]=1;
        }
        muted=false;denyStamp=-501;
        enabled=true;waiting=false;paused=false;action="";ticks.Interval=MotionTick;
        if(WithPets)StartPets();
    }
    void Lookup(){
        cursors.Clear();int[] types={0,1,2,2};
        for(int i=0;i<Win.Roles.Length;i++){
            var h=Win.LoadCursor(IntPtr.Zero,(IntPtr)Win.Roles[i]);
            if(h!=IntPtr.Zero)cursors[h]=types[i];
        }
    }
    void ReleaseGuard(){
        waiting=false;drawingPet=null;
        if(guard!=null){
            Guard old=guard;guard=null;old.Cancel();
            releasing=Task.Run(()=>old.Dispose());
            ObserveRelease(releasing);
        }
        if(layer!=null)layer.Hide();
        ack=time.ElapsedMilliseconds;
    }
    async void ObserveRelease(Task task){
        try{
            await task;
            if(!closing&&enabled&&releasing==task){Lookup();ack=lastNow=time.ElapsedMilliseconds;}
        }catch(Exception e){
            guardFailed=true;
            if(!closing)Fault(e);
        }
    }
    async void RestoreNow(){
        if(closing||check||recovering)return;
        recovering=true;
        try{
            Stop();
            try{await releasing;}catch{/* retry the system restore below */}
            bool ok=await Task.Run(()=>Win.Restore());
            if(!closing){Sync();Post("note "+(ok?"已恢复系统光标。":"恢复失败，请在 Windows 鼠标属性中重新应用指针方案。"));}
        }catch(Exception e){if(!closing)MessageBox.Show(e.Message,title);}
        finally{recovering=false;}
    }
    void StopCursor(){
        ResetStatus();ReleaseGuard();
        if(recording){recording=false;recordFrames.Clear();recordDelay.Clear();}
        if(hotkey){Win.UnregisterHotKey(Handle,hotkeyId);hotkey=false;}
        if(subscribed){Win.RegisterMouse(Handle,false);subscribed=false;}
    }
    void Stop(){
        sleepSinceMs=0;rewards.Clear();
        enabled=false;waiting=false;paused=false;muted=false;
        StopCursor();StopPets();
        if(autoAppliedProfile!=null){
            autoAppliedProfile=null;scale=baseline.Scale;volume=baseline.Volume;point=baseline.Point;UpdateProfileChecks();
        }
        lastProcess=null;
        int mins=(int)(activeMs/60000);if(activeMs%60000>=30000)mins++;
        if(mins>0)Bump("activeMin",mins);
        activeMs=0;
        WriteStats();
        locked=suspended=false;
        if(sessionReg){Win.WTSUnRegisterSessionNotification(Handle);sessionReg=false;}
        if(ready&&!closing){Post("hide");ticks.Interval=100;}
    }
    void Fault(Exception ex){
        if(closing)return;
        bool wasReady=ready;
        try{Stop();}catch{}
        if(check){Fail(ex);return;}
        if(!wasReady){ticks.Stop();MessageBox.Show("初始化失败。请确认 WebView2 运行时与配套文件齐全。\n"+ex.Message,title);Close();return;}
        if(recovering)return;
        try{BringBack();Sync();Post("note 光标已停用。"+ex.Message);}catch{}
        if(MessageBox.Show("光标已停用。\n"+ex.Message+"\n立即重新应用 Windows 系统光标？",
            title,MessageBoxButtons.YesNo,MessageBoxIcon.Warning)==DialogResult.Yes)RestoreNow();
    }

    void Tick(){
        if(!ready){
            if(time.ElapsedMilliseconds>20000)throw new TimeoutException("加载渲染器超时。");return;
        }
        if(!enabled)return;
        long now=time.ElapsedMilliseconds;
        if(SessionPaused||recovering||!releasing.IsCompleted||releasing.IsFaulted){
            lastNow=ack=now;return;
        }
        if((waiting||WithCursor)&&now-ack>2300)throw new TimeoutException("渲染超时，已停止光标。");
        if(recording&&now-recordStart>3600&&recordFrames.Count==0){recording=false;Post("note 未捕获到画面，录制已取消。");}
        if(guard!=null&&guard.Pulse())Lookup();
        if(waiting||check){
            if(WithCursor&&drawingPet!=null)cursorDue=true;
            return;
        }
        cursorDue=false;
        long delta=now-lastNow;
        lastNow=now;
        bool wasMuted=muted;
        if(now-denyStamp>500){denyStamp=now;CheckQuiet();}
        if(!muted&&!wasMuted&&(WithCursor||PetsVisible)){
            activeMs+=delta;
            TickBreak(now,delta);
            TrackTime(delta);TickGrowth(now);
        }else sleepSinceMs=0;
        if(now-statStamp>60000){statStamp=now;WriteStats();}
        if(muted||!releasing.IsCompleted||releasing.IsFaulted){wheel=edges=oldButtons=0;ack=now;return;}
        if(world!=null){
            if(PetsVisible)world.Step(now);
            if(watchPets&&now>=nextRoster){SendRoster();nextRoster=now+650;}
            if(!WithCursor){ack=now;PumpPets();return;}
        }
        int volumeKey=Win.GetAsyncKeyState(0xAF)<0?1:Win.GetAsyncKeyState(0xAE)<0?2:Win.GetAsyncKeyState(0xAD)<0?3:0;
        PollStatus(now,volumeKey);
        Win.CursorInfo ci=new Win.CursorInfo();ci.size=Marshal.SizeOf(ci);
        bool found=Win.GetCursorInfo(ref ci);
        int role;
        if(!found||ci.flags!=1||!cursors.TryGetValue(ci.handle,out role)){
            if(!paused){layer.Hide();Post("pause");paused=true;hiddenAt=now;}
            wheel=edges=oldButtons=0;oldVolume=volumeKey;ack=now;midAt=0;
            if(now-hiddenAt>900){Lookup();hiddenAt=now;}
            ticks.Interval=WithPets?MotionTick:25;
            // Typing can hide the pointer or select the I-beam. Leave
            // those roles alone and request just the temporary badge.
            if(!found||(ci.flags&2)!=0||now>=statusUntil){layer.Hide();PumpPets();return;}
            role=3;
        }else paused=false;
        Point p=ci.position;
        var nearest=Win.MonitorFromPoint(p,2);
        if(screen!=nearest){
            screen=nearest;uint dx,dy;
            dpi=nearest!=IntPtr.Zero&&Win.GetDpiForMonitor(nearest,0,out dx,out dy)==0&&dx>0?Math.Min(2.0,dx/96.0):1;
            bounds=SystemInformation.VirtualScreen;
        }
        if(role==3){
            Draw(now,p.X-bounds.Left,p.Y-bounds.Top,role,0,0,0,0,"");
            return;
        }
        int buttons=(Win.GetAsyncKeyState(1)<0?1:0)|(Win.GetAsyncKeyState(2)<0?2:0)|(Win.GetAsyncKeyState(4)<0?4:0);
        edges|=buttons&~oldButtons;oldButtons=buttons;
        string cmd=action,gesture=null;
        // interaction stats (local only). Gestures come from the user-editable rule table.
        if((edges&(1|2|4))!=0)Bump("clicks");
        if((edges&Win.EdgeX1)!=0){Bump("side1");gesture="xb1";}
        if((edges&Win.EdgeX2)!=0){Bump("side2");gesture="xb2";}
        if(wheel!=0)Bump("wheel");
        if(edges!=0||wheel!=0||cmd.Length>0||(volumeKey!=0&&oldVolume!=volumeKey))Bump("petHits_"+coat);
        if((edges&1)!=0){
            int dead=(int)Math.Max(8,8*dpi);
            if(now-lastLeftAt<=Win.GetDoubleClickTime()&&Math.Abs(p.X-bounds.Left-dblX)<dead&&Math.Abs(p.Y-bounds.Top-dblY)<dead){
                gesture="double";lastLeftAt=0;
            }else{lastLeftAt=now;dblX=p.X-bounds.Left;dblY=p.Y-bounds.Top;}
        }
        if(gesture!=null&&cmd.Length==0){string mapped;if(rules.TryGetValue(gesture,out mapped)&&mapped!="none")cmd=mapped;}
        // middle-button hold on the spot: pick screen colour, copy the selected format, show a bubble
        int hold=(int)Math.Max(8,8*dpi);
        if((buttons&4)!=0){
            if(midAt==0){midAt=now;midX=p.X;midY=p.Y;midDone=false;}
            else if(!midDone&&now-midAt>400&&Math.Abs(p.X-midX)<=hold&&Math.Abs(p.Y-midY)<=hold){midDone=true;Pick(p);}
        }else midAt=0;
        Draw(now,p.X-bounds.Left,p.Y-bounds.Top,role,buttons,edges,wheel,volumeKey!=oldVolume?volumeKey:0,cmd);
        oldVolume=volumeKey;action="";wheel=edges=0;
    }
    void Draw(long now,int x,int y,int role,int buttons,int pressed,int steps,int key,string cmd){
        drawingPet=null;waiting=true;expected=++seq;
        Post(string.Format(CultureInfo.InvariantCulture,"draw {0} {1} {2} {3} {4} {5} {6:0.###} {7} {8} {9} {10} {11} {12}",
            expected,now,x,y,bounds.Width,bounds.Height,dpi,role,buttons,pressed,steps,key,cmd));
    }
    void CaptureFrame(int n,int delay){
        recordDelay.Add(delay);
        if(recordSrc==null||recordSrc.Length<n*n)recordSrc=new int[n*n];
        recordFrames.Add(Gif.Capture(shared.Buffer,recordSrc,n));
    }
    void Frame(string[] p){
        if(!WithCursor||drawingPet!=null||!waiting||!enabled||p.Length!=6||int.Parse(p[1])!=expected)return;
        waiting=false;ack=time.ElapsedMilliseconds;
        int l=int.Parse(p[2]),t=int.Parse(p[3]),n=int.Parse(p[4]);
        if(n<1||n>cap)throw new InvalidDataException("帧尺寸异常。");
        Point at=check?new Point(-20000,-20000):new Point(l+bounds.Left,t+bounds.Top);
        layer.Present(shared.Buffer,n,at);
        if(p[5]=="badge")return; // No guard install, pose accounting or recording for badge-only frames.
        if(guard==null){
            guard=new Guard(check);guard.Start(point,PointStyle=="paw");
            Lookup();ack=time.ElapsedMilliseconds;
        }
        if(!check&&p[5]!=state&&!muted){state=p[5];observed.Add(state);Bump("pose_"+state);}
        if(check){
            // Pass all registered rigs through the same capture path without writing to Pictures.
            if(count>=traceFrames && (count-traceFrames)%3==0)CaptureFrame(n,99);
            TestFrame(p[5]);return;
        }
        if(recording){
            int delay2=(int)Math.Max(1,Math.Min(100,time.ElapsedMilliseconds-recordPrev));
            recordPrev=time.ElapsedMilliseconds;
            CaptureFrame(n,delay2);
            if(recordFrames.Count>=200||time.ElapsedMilliseconds-recordStart>3000)FinishRecord();
        }
        int delay=!WithPets&&p[5]=="sleep"?37:MotionTick;
        if(ticks.Interval!=delay)ticks.Interval=delay;
    }
    const int WM_WTSSESSION_CHANGE=0x02B1,WM_POWERBROADCAST=0x0218,WM_DISPLAYCHANGE=0x007E,WM_DPICHANGED=0x02E0;
    const int WTS_SESSION_LOCK=7,WTS_SESSION_UNLOCK=8,PBT_APMSUSPEND=4,PBT_APMRESUMEAUTOMATIC=18;
    void ResetDesktop(){
        if(world!=null)world.Pause();
        if(petMenu!=null)petMenu.Close();
        rewards.Clear();ReleaseGuard();ResetStatus();Post("hide");
        screen=IntPtr.Zero;bounds=SystemInformation.VirtualScreen;dpi=1;
        wheel=edges=oldButtons=oldVolume=0;
        lastLeftAt=midAt=sleepSinceMs=0;state=action="";
        paused=false;lastNow=ack=time.ElapsedMilliseconds;denyStamp=-501;
        if(!SessionPaused)Lookup();
    }
    protected override void WndProc(ref Message m){
        if(!closing&&!IsDisposed){
            if(m.Msg==0x312&&IsPetHotkey(m.WParam.ToInt32())){TogglePets();return;}
            if(m.Msg==0x312&&hotkey&&m.WParam.ToInt32()==hotkeyId){ControlChange(false);BringBack();return;}
            if(m.Msg==0x8001){BringBack();return;}
            if(m.Msg==0x8002){RestoreNow();return;}
            if(enabled&&!check){
                bool wasPaused=SessionPaused;
                if(m.Msg==WM_WTSSESSION_CHANGE){
                    int change=m.WParam.ToInt32();
                    if(change==WTS_SESSION_LOCK)locked=true;
                    if(change==WTS_SESSION_UNLOCK)locked=false;
                }else if(m.Msg==WM_POWERBROADCAST){
                    int change=m.WParam.ToInt32();
                    if(change==PBT_APMSUSPEND)suspended=true;
                    if(change==PBT_APMRESUMEAUTOMATIC||change==7)suspended=false;
                }
                if(wasPaused!=SessionPaused||m.Msg==WM_DISPLAYCHANGE||m.Msg==WM_DPICHANGED)ResetDesktop();
                if(!SessionPaused&&m.Msg==0xff)Win.Mouse(m.LParam,ref wheel,ref edges);
            }
        }
        base.WndProc(ref m);
    }
    async void BeginTest(){
        try{
            await Task.Delay(550);
            using(var output=File.Create(Path.Combine(evidence,"panel.png")))
                await core.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,output);
            var expectedFiles=staticCoats.SelectMany(id=>new[]{".cur","-idle.ani","-walk.ani","-run.ani","-roll.ani","-loading.ani","-signature.ani","-reaction.ani","-affection.ani"}.Select(s=>id+s)).OrderBy(x=>x,StringComparer.Ordinal);
            var files=Directory.GetFiles(Path.Combine(root,"cursors")).Where(x=>x.EndsWith(".cur",StringComparison.OrdinalIgnoreCase)||x.EndsWith(".ani",StringComparison.OrdinalIgnoreCase)).OrderBy(x=>Path.GetFileName(x),StringComparer.Ordinal).ToArray();
            if(!files.Select(Path.GetFileName).SequenceEqual(expectedFiles))throw new Exception("Unexpected set of exported cursors");
            foreach(var path in files){
                IntPtr cur=Win.LoadCursorFromFile(path);
                if(cur==IntPtr.Zero)throw new Exception("Invalid cursor "+path);
                Win.DestroyCursor(cur);messages.Add("LoadCursorFromFile OK "+Path.GetFileName(path));
            }
            messages.Add("PASS "+files.Length+" exported cursors");
            foreach(bool flag in new[]{false,true}){
                var marker=Win.Marker(flag);if(marker==IntPtr.Zero)throw new Exception("Invalid cursor marker");
                Win.DestroyCursor(marker);
            }
            StartActive();bounds=new Rectangle(-1920,0,3840,1080);Sync();
            TestDraw();
        }catch(Exception ex){Fault(ex);}
    }
    const int traceFrames=900, sequenceFrames=99;
    // Exercise the real input paths at 33 ms intervals. Each take starts
    // with a fresh renderer, including sign changes during a sustained roll.
    static readonly string[] performances={"signature","reaction","affection","walk","roll"};
    static readonly string[] shotPrefixes={"native-","native-act-","native-love-","native-walk-","native-roll-"};
    int EndTestFrame { get { return traceFrames+performances.Length*sequenceFrames*allCoats.Length; } }
    void TestDraw(){
        if(!enabled||closing)return;
        int i=count,x=1450,y=605,role=0,down=0,hit=0,steps=0,key=0;
        string cmd="";
        if(i<48)x=800+i*14;
        if(i>=48&&i<87)x=1458+(i-48)*3;else if(i>=87)x=1575;
        if(i==90)hit=1;if(i==112)hit=2;if(i==134)hit=4;
        if(i>=158&&i<=182){if(i==158)hit=1;down=1;x+=4*(i-158);}
        if(i>=183)x+=96;
        if(i>=204&&i<225)steps=-120;
        if(i==268)key=1;
        if(i>=320&&i<371)role=2;
        if(i==375)cmd="signature";
        if(i==475)cmd="spinFall";
        if(i==800)x+=72;
        if(i>=801)x+=72;
        if(i>=traceFrames){
            int shot=(i-traceFrames)/sequenceFrames;
            int index=shot/performances.Length, local=(i-traceFrames)%sequenceFrames;
            if(local==0){
                coat=allCoats[index];state="";
                scale=index==allCoats.Length-1?125:100;dpi=scale==125?1.5:1;
                Post("hide");Sync();messages.Add("Animal "+coat);
            }
            string actionName=performances[shot%performances.Length];
            if(actionName=="walk"){
                int phase=Math.Min(82,local);
                x+=phase*2;y-=phase*3;
            }else if(actionName=="roll"){
                if(local==1||local>=7&&local<32&&local%3==0)steps=(local%2==0?120:-120);
                if(local==78)steps=120;
            }else if(local==1)cmd=actionName;
            if(i==EndTestFrame-10){Hide();Post("tray");}
        }
        Draw(i*33L,x,y,role,down,hit,steps,key,cmd);
    }
    void TestFrame(string next){
        if(state!=next){state=next;messages.Add("frame "+count+" "+state);observed.Add(state);}
        if(count>=traceFrames){
            int shot=(count-traceFrames)/sequenceFrames, index=shot/performances.Length;
            int take=shot%performances.Length;
            if((count-traceFrames)%sequenceFrames==captures[allCoats[index]][take]){
                string expected=performances[take];
                if(next!=expected)throw new Exception("Missing "+expected+" for "+coat+": "+next);
                layer.Save(Path.Combine(evidence,shotPrefixes[take]+coat+".png"));
            }
        }
        count++;
        if(count<EndTestFrame){BeginInvoke(new Action(TestDraw));return;}
        Stop();
        foreach(var name in knownActions)
            if(!observed.Contains(name))throw new Exception("Missing state "+name);
        var sample=Path.Combine(evidence,"recording.gif");
        using(var file=File.Create(sample))Gif.Write(file,recordFrames,recordDelay);
        using(var img=Image.FromFile(sample)){
            var dim=new System.Drawing.Imaging.FrameDimension(img.FrameDimensionsList[0]);
            int expectedFrames=(EndTestFrame-traceFrames)/3;
            if(img.GetFrameCount(dim)!=expectedFrames)throw new Exception("Incomplete test GIF");
            for(int i=0;i<expectedFrames;i++){
                img.SelectActiveFrame(dim,i);
                using(var bmp=new Bitmap(img)){
                    int visible=0;
                    for(int y=0;y<128;y+=4)for(int x=0;x<128;x+=4)
                        if(bmp.GetPixel(x,y).A!=0)visible++;
                    if(visible<8||visible>500)throw new Exception("GIF coverage at "+i);
                }
            }
        }
        messages.Add("PASS "+recordFrames.Count+" GIF frames from "+(allCoats.Length*performances.Length)+" offscreen animal sequences");
        messages.Add("PASS "+count+" frames, all "+allCoats.Length+" signatures, reactions, greetings, rear walks and wheel rolls, "+knownActions.Length+" states");
        messages.Add("PASS shared BGRA, offscreen UpdateLayeredWindow, dry-run guard, tray, signed screen origin");
        messages.Add("No SetSystemCursor, user preference, or interaction statistics updates in this test.");
        File.WriteAllLines(Path.Combine(evidence,"windows-test.txt"),messages);
        Result=0;BeginInvoke(new Action(Close));
    }
    void Fail(Exception ex){
        messages.Add(ex.ToString());File.WriteAllLines(Path.Combine(evidence,"windows-test.txt"),messages);Result=2;
        ticks.Stop();BeginInvoke(new Action(Close));
    }
    [STAThread]public static int Main(string[] args){
        try{Win.SetProcessDpiAwarenessContext(new IntPtr(-4));}catch{Win.SetProcessDPIAware();}
        if(args.Length==4&&args[0]=="--guard")return Guard.Run(args);
        if(args.Length==1&&args[0]=="--restore"){
            var existing=Win.FindWindow(null,title);
            if(existing!=IntPtr.Zero&&Win.PostMessage(existing,0x8002,IntPtr.Zero,IntPtr.Zero))return 0;
            return Win.Restore()?0:1;
        }
        bool test=args.Length==1&&args[0]=="--check";
        bool start=args.Length==1&&args[0]=="--start";
        bool first;
        using(var mutex=new System.Threading.Mutex(true,@"Local\PawCoupLocal-"+(test?"check":"app"),out first)){
            if(!first){
                IntPtr hwnd=Win.FindWindow(null,title);if(hwnd!=IntPtr.Zero)Win.PostMessage(hwnd,0x8001,IntPtr.Zero,IntPtr.Zero);
                return 0;
            }
            Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);
            try{
                using(var app=new PawCoupApp(test,start)){
                    Application.ThreadException+=(s,e)=>app.Fault(e.Exception);
                    Application.Run(app);
                    return app.Result;
                }
            }catch(Exception ex){
                if(test)File.WriteAllText(Path.Combine(evidence,"windows-test.txt"),ex.ToString());
                else MessageBox.Show(ex.Message,title);
                return 3;
            }
        }
    }
}


