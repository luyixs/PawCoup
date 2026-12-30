using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading.Tasks;

sealed partial class PawCoupApp {
    static readonly string optionsPath=Path.Combine(data,"config.ini");
    readonly Dictionary<string,string> options=new Dictionary<string,string>();
    uint hotkeyModifiers=0x4003,hotkeyVk=0x79;
    int hotkeyId=4120;
    bool listing;

    static void AtomicWrite(string path,string text){
        string temp=path+".new";
        File.WriteAllText(temp,text);
        if(File.Exists(path))File.Replace(temp,path,path+".bak");else File.Move(temp,path);
    }
    string Option(string key,string fallback){
        string value;return options.TryGetValue(key,out value)?value:fallback;
    }
    void ReadOptions(){
        if(!File.Exists(optionsPath))return;
        try{
            foreach(string line in File.ReadAllLines(optionsPath)){
                int i=line.IndexOf('=');
                if(i>0)options[line.Substring(0,i)]=line.Substring(i+1);
            }
            uint mods,vk;
            if(ParseHotkey(Option("hotkey","3,121"),out mods,out vk)){
                hotkeyModifiers=mods;hotkeyVk=vk;
            }
        }catch{}
    }
    void SaveOptions(){
        if(check||!saveOnClose)return;
        options["schemaVersion"]="1";
        options["hotkey"]=(hotkeyModifiers&15)+","+hotkeyVk;
        AtomicWrite(optionsPath,string.Join("\r\n",options.Select(pair=>pair.Key+"="+pair.Value))+"\r\n");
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
    void SaveHotkey(string value){
        uint mods,vk;
        if(!ParseHotkey(value,out mods,out vk))throw new ArgumentException("请选择组合键。");
        if(hotkey&&hotkeyModifiers==mods&&hotkeyVk==vk)return;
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
        if(!enabled)Win.UnregisterHotKey(Handle,next);
        hotkey=enabled;hotkeyId=next;NotifyHotkey();
    }
    static IEnumerable<string> ExistingLines(string path){
        return File.Exists(path)?File.ReadAllLines(path):new string[0];
    }
    bool SettingsMessage(string[] p){
        try{
            switch(p[0]){
                case "getSettings":
                    LoadDeny();LoadGestures();NotifyHotkey();
                    Post("gestures "+rules["double"]+" "+rules["xb1"]+" "+rules["xb2"]);
                    Post("deny "+EncodeList(deny));return true;
                case "listProcesses":ListProcesses();return true;
                case "saveGestures":
                    if(p.Length!=4||p.Skip(1).Any(x=>x!="none"&&!knownActions.Contains(x)))return true;
                    var lines=ExistingLines(GestPath()).Where(line=>!rules.ContainsKey(line.Split('=')[0].Trim().ToLowerInvariant()));
                    AtomicWrite(GestPath(),string.Join("\r\n",lines.Concat(new[]{"double="+p[1],"xb1="+p[2],"xb2="+p[3]}))+"\r\n");
                    rules["double"]=p[1];rules["xb1"]=p[2];rules["xb2"]=p[3];break;
                case "saveDeny":
                    if(p.Length!=2)return true;
                    var names=p[1].Split(new[]{'|'},StringSplitOptions.RemoveEmptyEntries)
                        .Select(s=>ProcessLabel(Uri.UnescapeDataString(s))).Distinct().ToArray();
                    if(!names.All(ValidProcess))throw new ArgumentException("请填写进程名，例如 notepad.exe。");
                    var notes=ExistingLines(DenyPath()).Where(line=>line.Trim().Length>0&&!ValidProcess(ProcessLabel(line)));
                    AtomicWrite(DenyPath(),string.Join("\r\n",notes.Concat(names))+"\r\n");
                    deny=names;denyStamp=-501;Post("deny "+EncodeList(deny));break;
                case "saveHotkey":if(p.Length==2)SaveHotkey(p[1]);break;
                default:return false;
            }
            Post("settingNote 已保存。");
        }catch(Exception e){Post("settingNote 未保存 · "+e.Message);}
        return true;
    }
}
