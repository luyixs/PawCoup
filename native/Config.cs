using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;

// Unrecognised keys survive round trips. Each record occupies one line, including escaped lists.
sealed class AppConfig : Dictionary<string,string> {
    readonly string path;
    Dictionary<string,string> committed=new Dictionary<string,string>();
    public bool ProtectOriginal;
    public AppConfig(string filename){path=filename;}
    public string Get(string key,string fallback){
        string value;return TryGetValue(key,out value)?value:fallback;
    }
    public void Load(string legacy){
        if(File.Exists(path)){
            foreach(string line in File.ReadAllLines(path)){
                if(string.IsNullOrWhiteSpace(line)||line.StartsWith(";")||line.StartsWith("#"))continue;
                int i=line.IndexOf('=');
                if(i<=0||ContainsKey(line.Substring(0,i)))throw new FormatException("配置行无效或重复");
                Add(line.Substring(0,i),line.Substring(i+1));
            }
            if(Get("schemaVersion","")!="1"){
                ProtectOriginal=true;
                throw new FormatException("配置版本不受支持，原文件已保留");
            }
        }else if(File.Exists(legacy)){
            var parts=File.ReadAllText(legacy).Split((char[])null,StringSplitOptions.RemoveEmptyEntries);
            if(parts.Length<4)throw new FormatException("旧设置不完整");
            this["coat"]=parts[0];this["scale"]=parts[1];this["volume"]=parts[2];this["point"]=parts[3];
            if(parts.Length>=5)this["profile"]=parts[4];
        }
        foreach(string key in new[]{"point","caps","ime","volumeBadge","auto","freeCreate"})
            if(ContainsKey(key)&&this[key]!="1"&&this[key]!="0")throw new FormatException("开关无效 "+key);
        committed=new Dictionary<string,string>(this);
    }
    public void Reset(){Clear();committed.Clear();}
    void Rollback(){
        Clear();foreach(var pair in committed)Add(pair.Key,pair.Value);
    }
    public void Commit(){
        if(ProtectOriginal){
            Rollback();
            throw new IOException("原配置已保护，请检查 config.ini。");
        }
        this["schemaVersion"]="1";
        string content=string.Join("\r\n",this.Select(kv=>kv.Key+"="+kv.Value))+"\r\n";
        try{AtomicWrite(path,content);}
        catch{Rollback();throw;}
        committed=new Dictionary<string,string>(this);
    }
    public static void AtomicWrite(string path,string text){
        string temp=path+".new";
        File.WriteAllText(temp,text);
        if(File.Exists(path))File.Replace(temp,path,path+".bak");else File.Move(temp,path);
    }
}
