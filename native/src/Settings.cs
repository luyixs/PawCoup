using System;
using System.Collections.Generic;
using System.IO;
using System.Drawing;
using System.Globalization;
using System.Windows.Forms;
using System.Linq;
using System.Threading.Tasks;

sealed partial class PawCoupApp {
    readonly AppConfig options=new AppConfig(optionsPath);
    string configWarning;
    string mode="cursor";
    bool WithCursor {get{return mode!="pet";}}
    bool WithPets {get{return mode!="cursor";}}
    static readonly string[] idleStyles={"calm","normal","lively"};
    string PointStyle {get{return Option("pointStyle","dot")=="paw"?"paw":"dot";}}
    string IdleStyle {
        get {
            string value=Option("idleStyle","normal");
            return idleStyles.Contains(value)?value:"normal";
        }
    }
    uint hotkeyModifiers=0x4003,hotkeyVk=0x79;
    int hotkeyId=4120;
    int petHotkeyId=4122;
    bool petKeyRegistered;
    bool PetsVisible {get{return Option("petVisible","1")!="0";}}
    bool PerchEnabled {get{return Option("perchEnabled","1")!="0";}}
    int PetPercent {
        get{
            int n;
            return int.TryParse(Option("petScale","100"),out n)&&n>=60&&n<=180?n:100;
        }
    }
    string PetKey {
        get{
            uint mods,vk;
            return ParseHotkey(Option("petHotkey","3,80"),out mods,out vk)?(mods&15)+","+vk:"3,80";
        }
    }
    bool listing,watchPets;
    long nextRoster;
    List<PetSlot> roster=new List<PetSlot>();
    void ReadRoster(){
        foreach(string item in Option("pets","").Split('|')){
            var fields=item.Split(',');
            int id;
            if(fields.Length!=3||!int.TryParse(fields[0],out id)||id<1||id>4||
               roster.Any(s=>s.Id==id)||!allCoats.Contains(fields[1])||
               (fields[2]!="0"&&fields[2]!="1"))continue;
            roster.Add(new PetSlot(id,fields[1],fields[2]=="1"));
        }
        if(roster.Count==0)roster.Add(new PetSlot(1,coat,true));
    }
    void SendRoster(){
        var rows=new List<string>();
        foreach(var slot in roster){
            var p=world==null?null:world.FindPet(slot.Id);
            string status=p==null?"off":(!PetsVisible||SessionPaused||muted)?"hidden":p.State;
            rows.Add(slot+","+(p==null?0:(int)p.X)+","+(p==null?0:(int)p.Y)+","+status);
        }
        Post("petRoster "+string.Join("|",rows));
    }
    void ChangeRoster(string op,int id,string value){
        var next=new List<PetSlot>(roster);
        int index=next.FindIndex(s=>s.Id==id);
        if(op=="petAdd"){
            if(!allCoats.Contains(value)||next.Count>=4)return;
            int free=Enumerable.Range(1,4).First(n=>next.All(s=>s.Id!=n));
            next.Add(new PetSlot(free,value,true));
        }else if(index<0)return;
        else if(op=="petRemove"&&next.Count>1)next.RemoveAt(index);
        else if(op=="petCoat"&&allCoats.Contains(value))next[index]=new PetSlot(id,value,next[index].Perch);
        else if(op=="petPerch"&&(value=="1"||value=="0"))next[index]=new PetSlot(id,next[index].Coat,value=="1");
        else if(op=="petEdit"){Post("petAtelier "+next[index].Coat);return;}
        else return;
        options["pets"]=string.Join("|",next);
        try{SaveOptions();}
        catch(Exception ex){Post("settingNote 阵容未保存 · "+ex.Message);SendRoster();return;}
        roster=next;
        if(drawingPet!=null&&drawingPet.Id==id){drawingPet=null;waiting=false;}
        if(world!=null){world.Reconcile(roster);world.AcceptFiles(FileFeed);}
        if(op=="petRemove"||op=="petCoat")Post("forgetPet "+id);
        SendRoster();
    }

    string Option(string key,string fallback){return options.Get(key,fallback);}
    void ReadSettings(){
        bool migrate=!File.Exists(optionsPath)&&File.Exists(prefs);
        try{
            options.Load(prefs);
            string requested=Option("mode","cursor");
            if(requested=="pet"||requested=="hybrid")mode=requested;
            string name=Option("profile","daily");
            var scene=Scene.Parse(Option("scale","100")+","+Option("volume","0")+","+Option("point","1"));
            uint mods,vk;
            if(!profileNames.Contains(name)||!ParseHotkey(Option("hotkey","3,121"),out mods,out vk)
                ||!formats.Contains(Option("colorFormat","HEX")))throw new FormatException("场景、热键或取色格式无效");
            int minutes;
            if(!int.TryParse(Option("breakMinutes","0"),out minutes)||!intervals.Contains(minutes))
                throw new FormatException("休息提醒间隔无效");
            foreach(string key in profileNames)
                if(options.ContainsKey("profile."+key))profiles[key]=Scene.Parse(options["profile."+key]);
            autoProfileRules=ParseRules(Option("rules",""));
            foreach(string sample in Option("recent","").Split(new[]{'|'},StringSplitOptions.RemoveEmptyEntries).Take(8)){
                DateTime stamp;
                if(sample.Length<8||sample[6]!=','||!sample.Take(6).All(Uri.IsHexDigit)||
                   !DateTime.TryParseExact(sample.Substring(7),"yyyy-MM-dd HH:mm:ss",CultureInfo.InvariantCulture,DateTimeStyles.None,out stamp))
                    throw new FormatException("取色记录无效");
                recent.Add(sample);
            }
            string pet=Option("coat",coat);
            // The page registers available IDs after configuration is read.
            if(ValidId(pet))coat=pet;
            hotkeyModifiers=mods;hotkeyVk=vk;
            scale=scene.Scale;volume=scene.Volume;point=scene.Point;baseProfile=name;
            autoProfileEnabled=Option("auto","0")=="1";
            breakMinutes=minutes;LoadTools();
        }catch(Exception ex){
            options.Reset();recent.Clear();autoProfileRules.Clear();
            foreach(var kv in DefaultProfiles())profiles[kv.Key]=kv.Value;
            options.ProtectOriginal=options.ProtectOriginal||ex is IOException||ex is UnauthorizedAccessException;
            configWarning="配置读取失败，已使用默认值。原文件保留。"+ex.Message;
        }
        baseline=CurrentScene();
        if(migrate&&configWarning==null)WriteSettings(); // Leave settings.txt intact as a migration backup.
    }
    void SaveOptions(){
        if(check||!saveOnClose||!ValidId(coat))return;
        options["mode"]=mode;
        options["hotkey"]=(hotkeyModifiers&15)+","+hotkeyVk;
        options["coat"]=coat;options["profile"]=baseProfile;
        options["scale"]=baseline.Scale.ToString(CultureInfo.InvariantCulture);
        options["volume"]=baseline.Volume.ToString(CultureInfo.InvariantCulture);
        options["point"]=baseline.Point?"1":"0";
        options["recent"]=string.Join("|",recent);
        options.Commit();
        configWarning=null;
    }
    void WriteSettings(){
        if(check||!saveOnClose||configWarning!=null)return;
        try{SaveOptions();}
        catch(Exception e){
            string message="配置未保存。"+e.Message;
            if(ready&&!closing)Post("note "+message);else configWarning=message;
        }
    }
    static bool ValidProcess(string name){
        return name.Length>0&&name.Length<=255&&name.IndexOfAny(Path.GetInvalidFileNameChars())<0
            &&!name.StartsWith("#")&&!name.StartsWith(";");
    }
    static string EncodeList(IEnumerable<string> values){
        return string.Join("|",values.Select(Uri.EscapeDataString));
    }
    async void ListProcesses(){
        if(listing)return;
        listing=true;
        try{
            string[] names=await Task.Run(()=>Win.VisibleProcesses());
            if(!closing)Post("processes "+EncodeList(names.Select(ProcessLabel).Where(ValidProcess).Distinct()));
        }catch{if(!closing)Post("settingNote 无法读取窗口列表，请手动添加。");}
        finally{listing=false;}
    }
    static bool ParseHotkey(string value,out uint modifiers,out uint vk){
        var fields=value.Split(',');
        modifiers=vk=0;
        if(fields.Length!=2||!uint.TryParse(fields[0],out modifiers)||modifiers<1||modifiers>7||
           !uint.TryParse(fields[1],out vk))return false;
        modifiers|=0x4000; // MOD_NOREPEAT
        return vk==19||(vk>=48&&vk<=57)||(vk>=65&&vk<=90)||(vk>=112&&vk<=123);
    }
    void NotifyHotkey(){Post("hotkey "+(hotkeyModifiers&15)+","+hotkeyVk);}
    void ApplyPetSettings(){
        if(world==null)return;
        world.PetScale=PetPercent/100.0;
        world.Perch=PerchEnabled;
        world.MusicDance=Option("musicDance","0")=="1";
    }
    bool FileFeed {get{return Option("fileFeed","0")=="1";}}
    void SendPetTools(){
        Post("musicDance "+(Option("musicDance","0")=="1"?"1":"0"));
        Post("petTools "+(FileFeed?1:0)+" "+(world!=null&&world.HasYarn?1:0));
    }
    void SendPetSettings(){
        SendPetTools();
        SendRoster();
        Post("petSettings "+PetKey+" "+(PerchEnabled?1:0)+" "+PetPercent+" "+(PetsVisible?1:0));
        if(enabled&&WithPets&&!petKeyRegistered)
            Post("settingNote 桌宠隐显热键已被占用，请另选组合键。");
    }
    void RegisterPetHotkey(){
        if(petKeyRegistered||!enabled||!WithPets||check)return;
        uint mods,vk;
        if(ParseHotkey(PetKey,out mods,out vk)&&(mods!=hotkeyModifiers||vk!=hotkeyVk))
            petKeyRegistered=Win.RegisterHotKey(Handle,petHotkeyId,mods,vk);
        if(!petKeyRegistered)Post("note 桌宠隐显热键不可用。请在桌宠设置中更换组合键。");
    }
    void UnregisterPetHotkey(){
        if(petKeyRegistered)Win.UnregisterHotKey(Handle,petHotkeyId);
        petKeyRegistered=false;
    }
    bool IsPetHotkey(int id){return petKeyRegistered&&id==petHotkeyId;}
    void SavePetHotkey(string value){
        uint mods,vk;
        if(!ParseHotkey(value,out mods,out vk))throw new ArgumentException("请选择有效的桌宠隐显组合键。");
        if(mods==hotkeyModifiers&&vk==hotkeyVk)throw new ArgumentException("请与系统光标恢复热键区分。");
        string key=(mods&15)+","+vk;
        if(petKeyRegistered&&PetKey==key)return;
        int next=petHotkeyId==4122?4123:4122;
        if(!Win.RegisterHotKey(Handle,next,mods,vk))
            throw new ArgumentException("桌宠隐显热键已被占用，原设置未变。");
        try{
            options["petHotkey"]=key;
            SaveOptions();
        }catch{
            Win.UnregisterHotKey(Handle,next);throw;
        }
        UnregisterPetHotkey();
        if(enabled&&WithPets){petHotkeyId=next;petKeyRegistered=true;}
        else Win.UnregisterHotKey(Handle,next);
    }
    void SavePetSetting(string key,string value){
        try{
            if(key=="petHotkey")SavePetHotkey(value);
            else{
                if(key=="petScale"){
                    int n;
                    if(!int.TryParse(value,out n)||n<60||n>180)throw new ArgumentException("桌宠大小应为 60% 至 180%。");
                    value=n.ToString(CultureInfo.InvariantCulture);
                }else if(value!="1"&&value!="0")throw new ArgumentException("桌宠开关值无效。");
                options[key]=value;SaveOptions();
                ApplyPetSettings();
                if(key=="petVisible")UpdateVisibility();
            }
            Post("settingNote 已保存。");
        }catch(Exception error){
            Post("settingNote 未保存 · "+error.Message);
            Post("note 桌宠设置未保存 · "+error.Message);
        }finally{SendPetSettings();}
    }
    void TogglePets(){SavePetSetting("petVisible",PetsVisible?"0":"1");}
    void TogglePerch(){SavePetSetting("perchEnabled",PerchEnabled?"0":"1");}
    void SaveHotkey(string value){
        uint mods,vk;
        if(!ParseHotkey(value,out mods,out vk))throw new ArgumentException("请选择组合键。");
        if(hotkey&&hotkeyModifiers==mods&&hotkeyVk==vk)return;
        if(PetKey==(mods&15)+","+vk)throw new ArgumentException("请与桌宠隐显热键区分。");
        // Reserve the replacement first. A collision or failed save never removes the current escape route.
        int next=hotkeyId==4120?4121:4120;
        if(!Win.RegisterHotKey(Handle,next,mods,vk))
            throw new ArgumentException("组合键已被占用或由系统保留。原设置未变，请换一个组合键。");
        uint oldMods=hotkeyModifiers,oldVk=hotkeyVk;
        try{
            hotkeyModifiers=mods;hotkeyVk=vk;
            SaveOptions();
        }catch{
            hotkeyModifiers=oldMods;hotkeyVk=oldVk;
            Win.UnregisterHotKey(Handle,next);throw;
        }
        if(hotkey)Win.UnregisterHotKey(Handle,hotkeyId);
        if(!enabled||!WithCursor)Win.UnregisterHotKey(Handle,next);
        hotkey=enabled&&WithCursor;hotkeyId=next;NotifyHotkey();
    }
    static IEnumerable<string> ExistingLines(string path){
        return File.Exists(path)?File.ReadAllLines(path):new string[0];
    }
    bool SettingsMessage(string[] p){
        try{
            switch(p[0]){
                case "getSettings":
                    LoadDeny();LoadGestures();NotifyHotkey();SendProfiles();SendTools();SendColors();SendBreak();
                    SendPetSettings();
                    Post("gestures "+rules["double"]+" "+rules["xb1"]+" "+rules["xb2"]);
                    Post("deny "+EncodeList(deny));return true;
                case "petHotkey":case "perchEnabled":case "petScale":case "petVisible":
                    if(p.Length==2)SavePetSetting(p[0],p[1]);
                    return true;
                case "musicDance":
                    if(p.Length==2&&(p[1]=="1"||p[1]=="0")){
                        options["musicDance"]=p[1];
                        try{SaveOptions();ApplyPetSettings();}finally{SendPetTools();}
                    }
                    return true;
                case "fileFeed":
                    if((p.Length==2&&p[1]=="0")||(p.Length==3&&p[1]=="1"&&p[2]=="confirmed")){
                        options["fileFeed"]=p[1];
                        try{SaveOptions();if(world!=null)world.AcceptFiles(FileFeed);}
                        finally{SendPetTools();}
                    }
                    return true;
                case "yarn":Toy();return true;
                case "snack":if(CanPlay)world.Perform("snack");return true;
                case "watchPets":watchPets=p.Length==2&&p[1]=="1";if(watchPets)SendRoster();return true;
                case "petAdd":if(p.Length==2)ChangeRoster(p[0],0,p[1]);return true;
                case "petRemove":case "petCoat":case "petPerch":case "petEdit":
                    int instance;
                    if(p.Length>=2&&int.TryParse(p[1],out instance))ChangeRoster(p[0],instance,p.Length==3?p[2]:"");
                    return true;
                case "recallPrimary":
                    if(world!=null){
                        if(!PetsVisible)TogglePets();
                        world.Recall(Screen.PrimaryScreen.WorkingArea);
                    }
                    return true;
                case "recallPets":RecallPets();return true;
                case "listProcesses":ListProcesses();return true;
                case "saveGestures":
                    if(p.Length!=4||p.Skip(1).Any(x=>x!="none"&&!knownActions.Contains(x)))return true;
                    var lines=ExistingLines(GestPath()).Where(line=>!rules.ContainsKey(line.Split('=')[0].Trim().ToLowerInvariant()));
                    AppConfig.AtomicWrite(GestPath(),string.Join("\r\n",lines.Concat(new[]{"double="+p[1],"xb1="+p[2],"xb2="+p[3]}))+"\r\n");
                    rules["double"]=p[1];rules["xb1"]=p[2];rules["xb2"]=p[3];break;
                case "saveDeny":
                    if(p.Length!=2)return true;
                    var names=p[1].Split(new[]{'|'},StringSplitOptions.RemoveEmptyEntries)
                        .Select(s=>ProcessLabel(Uri.UnescapeDataString(s))).Distinct().ToArray();
                    if(!names.All(ValidProcess))throw new ArgumentException("请填写进程名，例如 notepad.exe。");
                    var notes=ExistingLines(DenyPath()).Where(line=>line.Trim().Length>0&&!ValidProcess(ProcessLabel(line)));
                    AppConfig.AtomicWrite(DenyPath(),string.Join("\r\n",notes.Concat(names))+"\r\n");
                    deny=names;denyStamp=-501;Post("deny "+EncodeList(deny));break;
                case "applyProfile":
                    if(p.Length==2&&profiles.ContainsKey(p[1]))ApplyProfile(p[1]);
                    return true;
                case "saveProfile":
                    if(p.Length!=2||!profiles.ContainsKey(p[1]))return true;
                    options["profile."+p[1]]=CurrentScene().ToString();
                    SaveOptions();profiles[p[1]]=CurrentScene();
                    Post("profileSaved "+p[1]+" "+profiles[p[1]]);break;
                case "saveAuto":
                    if(p.Length!=3)return true;
                    var nextRules=ParseRules(p[2]);
                    options["auto"]=p[1]=="1"?"1":"0";
                    options["rules"]=p[2];
                    SaveOptions();
                    autoProfileRules=nextRules;autoProfileEnabled=p[1]=="1";
                    if(autoAppliedProfile!=null){autoAppliedProfile=null;SetScene(baseline);}
                    lastProcess=null;denyStamp=-501;SendProfiles();break;
                case "pointStyle":
                    if(p.Length!=2||(p[1]!="dot"&&p[1]!="paw"))return true;
                    options["pointStyle"]=p[1];
                    try{
                        SaveOptions();
                        if(enabled&&point&&guard!=null)guard.SetStyle(PointStyle=="paw");
                    }finally{Sync();}
                    break;
                case "idleStyle":
                    if(p.Length!=2||!idleStyles.Contains(p[1]))return true;
                    options["idleStyle"]=p[1];
                    try{SaveOptions();}finally{Sync();}
                    break;
                case "diagnosis":DiagnoseInput(false);return true;
                case "previewBadge":DiagnoseInput(true);return true;
                case "saveTools":
                    int duration;
                    if(p.Length!=6||p.Skip(1).Take(3).Any(v=>v!="0"&&v!="1")||!formats.Contains(p[4])||
                        !int.TryParse(p[5],out duration)||!badgeDurations.Contains(duration)){
                        SendTools();throw new ArgumentException("气泡设置无效。");
                    }
                    options["caps"]=p[1];options["ime"]=p[2];options["volumeBadge"]=p[3];
                    options["colorFormat"]=p[4];options["badgeMs"]=duration.ToString(CultureInfo.InvariantCulture);
                    try{SaveOptions();}catch{SendTools();throw;}
                    bool reset=capsBadge!=(p[1]=="1")||imeBadge!=(p[2]=="1");
                    LoadTools();
                    if(reset)ResetStatus();
                    break;
                case "copyColor":
                    int index;
                    if(p.Length==2&&int.TryParse(p[1],out index)&&index>=0&&index<recent.Count)
                        CopyColor(recent[index].Substring(0,6));
                    return true;
                case "breakInterval":
                    int minutes;
                    if(p.Length!=2||!int.TryParse(p[1],out minutes)||!intervals.Contains(minutes))return true;
                    options["breakMinutes"]=minutes.ToString();SaveOptions();
                    breakMinutes=minutes;ResetBreak(false);break;
                case "resetBreak":ResetBreak(false);return true;
                case "skipBreak":ResetBreak(true);return true;
                case "saveHotkey":if(p.Length==2)SaveHotkey(p[1]);break;
                default:return false;
            }
            Post("settingNote 已保存。");
        }catch(Exception e){Post("settingNote 未保存 · "+e.Message);}
        return true;
    }
    sealed class Scene {
        public readonly int Scale,Volume;
        public readonly bool Point;
        public Scene(int s,int v,bool p){Scale=s;Volume=v;Point=p;}
        public override string ToString(){return Scale+","+Volume+","+(Point?"1":"0");}
        public static Scene Parse(string value){
            var fields=value.Split(',');
            int s,v;
            if(fields.Length!=3||!int.TryParse(fields[0],out s)||s<45||s>150||
                !int.TryParse(fields[1],out v)||v<0||v>100||(fields[2]!="0"&&fields[2]!="1"))
                throw new FormatException("场景参数无效");
            return new Scene(s,v,fields[2]=="1");
        }
    }
    readonly Dictionary<string,Scene> profiles=DefaultProfiles();
    static Dictionary<string,Scene> DefaultProfiles(){
        return new Dictionary<string,Scene>{
        {"work",new Scene(80,0,true)},{"daily",new Scene(100,0,true)},{"play",new Scene(115,55,false)}
        };
    }
    Scene baseline;
    string lastProcess,autoAppliedProfile;
    bool autoProfileEnabled;
    Dictionary<string,string> autoProfileRules=new Dictionary<string,string>();
    Scene CurrentScene(){return new Scene(scale,volume,point);}
    Dictionary<string,string> ParseRules(string raw){
        var map=new Dictionary<string,string>();
        if(raw=="")return map;
        foreach(string item in raw.Split('|')){
            var pair=item.Split(',');
            string proc=ProcessLabel(Uri.UnescapeDataString(pair[0]));
            if(pair.Length!=2||!ValidProcess(proc)||!profiles.ContainsKey(pair[1]))
                throw new FormatException("请填写进程名并选择场景。");
            map[proc]=pair[1];
        }
        return map;
    }
    void SendProfiles(){
        Post("profiles "+(autoAppliedProfile??baseProfile)+" "+string.Join("|",profileNames.Select(n=>profiles[n].ToString()))
            +" "+(autoProfileEnabled?"1":"0")+" "+string.Join("|",autoProfileRules.Select(k=>Uri.EscapeDataString(k.Key)+","+k.Value)));
    }
    void UpdateProfileChecks(){
        if(profileItems==null)return;
        for(int i=0;i<profileItems.Length;i++)profileItems[i].Checked=profileNames[i]==(autoAppliedProfile??baseProfile);
    }
    void RememberManual(){
        if(autoAppliedProfile!=null)baseProfile=autoAppliedProfile;
        autoAppliedProfile=null;baseline=CurrentScene();
        UpdateProfileChecks();
    }
    void SetScene(Scene next){
        bool changed=point!=next.Point;
        scale=next.Scale;volume=next.Volume;point=next.Point;
        if(enabled&&WithCursor&&changed)ReleaseGuard();
        UpdateProfileChecks();Sync();
    }
    void ApplyProfile(string name){
        if(!ready)return;
        baseProfile=name;autoAppliedProfile=null;
        baseline=profiles[name];SetScene(baseline);
        // The tray can briefly own the foreground. Keep the last sampled app until it changes.
        WriteSettings();Post("currentProfile "+name);
    }
    void CheckAutoProfile(string process){
        if(lastProcess==process)return;
        lastProcess=process;
        string target=null;
        if(autoProfileEnabled)autoProfileRules.TryGetValue(process,out target);
        if(autoAppliedProfile==target)return;
        autoAppliedProfile=target;
        SetScene(target==null?baseline:profiles[target]);
        Post("currentProfile "+(target??baseProfile));
    }

    readonly ToolStripMenuItem partners=new ToolStripMenuItem("切换伙伴");
    readonly ToolStripMenuItem performancesMenu=new ToolStripMenuItem("快捷表演");
    readonly Dictionary<string,string[]> labels=new Dictionary<string,string[]>();
    static bool ValidId(string id){
        return !string.IsNullOrEmpty(id)&&id.All(c=>(c>='a'&&c<='z')||(c>='0'&&c<='9')||c=='_');
    }
    void BuildPartners(string[] p){
        if(p.Length!=allCoats.Length+1)throw new InvalidDataException("角色资料数量无效。");
        foreach(string entry in p.Skip(1)){
            var fields=entry.Split('|').Select(Uri.UnescapeDataString).ToArray();
            if(fields.Length!=7||!allCoats.Contains(fields[0])||labels.ContainsKey(fields[0])
                ||fields.Any(string.IsNullOrEmpty)||(fields[5]!="0"&&fields[5]!="1"))
                throw new InvalidDataException("角色资料无效。");
            var frames=fields[6].Split(',').Select(int.Parse).ToArray();
            if(frames.Length!=performances.Length||frames.Any(n=>n<0||n>=sequenceFrames))
                throw new InvalidDataException("角色关键帧无效。");
            labels.Add(fields[0],fields);
            captures.Add(fields[0],frames);
            if(fields[5]=="1")staticCoats.Add(fields[0]);
        }
        if(check)return;
        foreach(string name in allCoats){
            string id=name;
            var item=new ToolStripMenuItem(labels[id][1],null,delegate{SwitchCoat(id);});
            item.Tag=id;partners.DropDownItems.Add(item);
        }
        foreach(string name in new[]{"signature","reaction","affection","roll"}){
            string key=name;
            performancesMenu.DropDownItems.Add(new ToolStripMenuItem(key,null,delegate{
                if(!ready)return;
                if(!enabled)BringBack();
                Post("perform "+key);
            }));
        }
        UpdatePartners();
    }
    void UpdatePartners(){
        foreach(ToolStripMenuItem item in partners.DropDownItems)item.Checked=(string)item.Tag==coat;
        var titles=new[]{"招牌动作","小剧场","撒娇","前滚翻"};
        for(int i=0;i<4;i++)
            performancesMenu.DropDownItems[i].Text=titles[i]+(i<3?" · "+labels[coat][i+2]:"");
    }
    void SwitchCoat(string id){
        if(!ready||!labels.ContainsKey(id))return;
        EvaluateGrowth(enabled&&!muted&&!SessionPaused);
        coat=id;
        if(!WithCursor&&roster.Count>0)ChangeRoster("petCoat",roster[0].Id,id);
        stats["seen_"+coat]=1;
        state=action="";sleepSinceMs=0;
        // Drop a late frame from the old animal before accounting activity for the new one.
        waiting=false;ack=time.ElapsedMilliseconds;
        UpdatePartners();WriteSettings();Sync();
    }
    static readonly string[] formats={"HEX","RGB","HSL"};
    readonly List<string> recent=new List<string>();
    string colorFormat="HEX";
    static readonly int[] badgeDurations={800,1200,1800,2400};
    bool capsBadge,imeBadge,volumeBadge,querying;
    bool? capsState;
    int statusGeneration,badgeMs=1200,diagnosis;
    long nextStatus,switchUntil,statusUntil;
    Win.InputStatus inputStatus;
    bool? pendingIme;
    IntPtr pendingFocus;
    void LoadTools(){
        capsBadge=Option("caps","0")=="1";imeBadge=Option("ime","0")=="1";
        volumeBadge=Option("volumeBadge","0")=="1";
        string chosen=Option("colorFormat","HEX");
        colorFormat=formats.Contains(chosen)?chosen:"HEX";
        int ms;
        badgeMs=int.TryParse(Option("badgeMs","1200"),out ms)&&badgeDurations.Contains(ms)?ms:1200;
    }
    void SendTools(){
        Post("tools "+(capsBadge?1:0)+" "+(imeBadge?1:0)+" "+(volumeBadge?1:0)+" "+colorFormat+" "+badgeMs);
    }
    void ResetStatus(){
        statusGeneration++;inputStatus=new Win.InputStatus();
        capsState=pendingIme=null;nextStatus=switchUntil=statusUntil=0;
    }
    void StatusBubble(string text){
        statusUntil=time.ElapsedMilliseconds+badgeMs;
        Post("badge "+badgeMs+" "+text);
    }
    static bool CapsOn(){return (Win.GetKeyState(0x14)&1)!=0;}
    void PollStatus(long now,int key){
        if(volumeBadge&&key!=0&&oldVolume!=key)StatusBubble(key==1?"音量 ＋":key==2?"音量 －":"切换静音");
        if(imeBadge&&Win.SwitchingLayout())switchUntil=now+360;
        if(now<nextStatus||(!capsBadge&&!imeBadge))return;
        nextStatus=now+90;
        if(capsBadge){
            bool caps=CapsOn();
            if(capsState.HasValue&&capsState.Value!=caps)StatusBubble(caps?"CAPS ON":"CAPS OFF");
            capsState=caps;
        }
        if(imeBadge&&!querying)ReadIme(statusGeneration);
    }
    async void ReadIme(int generation){
        querying=true;
        var previous=inputStatus;
        try{
            var next=await Task.Run(()=>Win.NativeInput(previous));
            if(closing||!enabled||muted||SessionPaused||generation!=statusGeneration||
                Win.GetForegroundWindow()!=next.Window)return;
            if(previous.Window!=next.Window||!previous.Available){
                // Never announce a baseline from a different application.
                pendingIme=null;inputStatus=next;return;
            }
            if(!next.Available){pendingIme=null;return;}
            bool layout=previous.Layout!=next.Layout;
            bool changed=layout||previous.IsChinese!=next.IsChinese||next.SignalChanged;
            bool switching=time.ElapsedMilliseconds<=switchUntil;
            if(changed&&!layout&&!switching&&next.Focus!=previous.Focus&&
                (pendingFocus!=next.Focus||pendingIme!=next.IsChinese)){
                // Confirm an unprompted child-focus change once. Keep the
                // old baseline if the control returns a transient default.
                pendingFocus=next.Focus;pendingIme=next.IsChinese;
                return;
            }
            pendingIme=null;
            inputStatus=next;
            if(changed)StatusBubble(next.IsChinese?"中":"EN");
        }catch{pendingIme=null;}
        finally{querying=false;}
    }
    async void DiagnoseInput(bool demo){
        int request=++diagnosis;
        var previous=inputStatus;
        try{
            var info=await Task.Run(()=>Win.NativeInput(previous));
            if(closing||request!=diagnosis)return;
            if(Win.GetForegroundWindow()!=info.Window){
                Post("diagnosis 前台窗口已切换，请刷新。");return;
            }
            string language=info.Available?(info.IsChinese?"中":"EN"):"未识别";
            string caps=CapsOn()?"CAPS ON":"CAPS OFF";
            Post("diagnosis "+info.LayoutHex+" · "+language+" · "+caps+" · "+info.Method);
            if(demo){
                string text=info.Available?language:caps;
                Post("previewBadge "+badgeMs+" "+text);
                if(enabled&&!muted&&!SessionPaused)StatusBubble(text);
            }
        }catch{if(!closing&&request==diagnosis)Post("diagnosis 无法读取输入法状态，请重试。");}
    }
    void SendColors(){Post("colors "+EncodeList(recent));}
    string FormatColor(string hex){
        var c=Color.FromArgb(int.Parse(hex,NumberStyles.HexNumber,CultureInfo.InvariantCulture));
        if(colorFormat=="RGB")return string.Format(CultureInfo.InvariantCulture,"rgb({0}, {1}, {2})",c.R,c.G,c.B);
        if(colorFormat=="HSL")return string.Format(CultureInfo.InvariantCulture,"hsl({0}, {1:0}%, {2:0}%)",
            (int)Math.Round(c.GetHue())%360,c.GetSaturation()*100,c.GetBrightness()*100);
        return "#"+hex;
    }
    void CopyColor(string hex){
        string value=FormatColor(hex);
        try{
            Clipboard.SetDataObject(value,true,0,0);
            Post("badgeColor "+hex+" 2400 "+value);
            Post("settingNote 已复制 "+value);
        }catch{
            Post("note 剪贴板被占用，颜色未复制。");Post("settingNote 剪贴板被占用，请重试。");
        }
    }
    readonly ToolStripMenuItem breakMenu=new ToolStripMenuItem();
    static readonly int[] intervals={0,30,45,60,90};
    int breakMinutes;
    long breakElapsedMs,sleepSinceMs,breakCooldown,lastRemaining=-1;
    bool skipBreak;
    void ResetBreak(bool skip){
        // Skip silences just the upcoming boundary. Restart begins a full new interval now.
        if(!skip)breakElapsedMs=0;
        skipBreak=skip&&breakMinutes!=0;
        BreakStatus(true);
    }
    void SendBreak(){
        Post("breakInterval "+breakMinutes);
        BreakStatus(true);
    }
    void BreakStatus(bool force){
        long remaining=Math.Max(0,(breakMinutes*60000L-breakElapsedMs+59999)/60000);
        if(!force&&lastRemaining==remaining)return;
        lastRemaining=remaining;
        string label=breakMinutes==0?"已关闭":(skipBreak?"已跳过本次 · ":"")+"剩余 "+remaining+" 分钟";
        breakMenu.Text="休息计时 · "+label;
        breakMenu.Enabled=breakMinutes!=0;
        if(ready)Post("breakStatus "+label);
    }
    void TickBreak(long now,long delta){
        if(breakMinutes==0)return;
        if(state!="sleep"||CanPlay)sleepSinceMs=0;
        else if(sleepSinceMs==0)sleepSinceMs=now;
        else if(now-sleepSinceMs>=300000){
            if(breakElapsedMs>0)ResetBreak(false);
            return;
        }
        breakElapsedMs+=delta;
        if(breakElapsedMs>=breakMinutes*60000L){
            if(!skipBreak&&now>=breakCooldown){
                if(CanPlay)world.RestReminder();
                else if(WithCursor){
                    if(action.Length==0)action="stretch";
                    Post("badge 4000 伸个懒腰吧");
                }
                breakCooldown=now+4000;
            }
            ResetBreak(false);
        }else BreakStatus(false);
    }
}
