using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;

sealed partial class PawCoupApp {
    // Thresholds use minutes plus a small, permanent credit for interactions.
    static readonly int[] milestones={0,10,45,120,300,600,1200,2100,3300,4800};
    readonly Queue<string> rewards=new Queue<string>();
    long growthStamp,nextReward;
    bool freeCreate;
    int Value(string key){int n;return stats.TryGetValue(key,out n)?Math.Max(0,n):0;}
    int Score(string id){
        return (int)Math.Min(milestones.Last(),(long)Value("petMin_"+id)+Value("petHits_"+id)/20);
    }
    int Level(string id){
        int score=Score(id);
        return milestones.Count(threshold=>score>=threshold);
    }
    int PartnersSeen(){return allCoats.Count(id=>Value("seen_"+id)>0);}
    int PosesSeen(){return knownActions.Count(n=>observed.Contains(n)||Value("pose_"+n)>0);}
    sealed class Achievement {
        public readonly string Key,Name,Hint,Reward;
        public readonly Func<PawCoupApp,bool> Earned;
        public Achievement(string key,string name,string hint,Func<PawCoupApp,bool> earned,string reward=null){
            Key=key;Name=name;Hint=hint;Earned=earned;Reward=reward;
        }
    }
    static readonly Achievement[] achievements={
        new Achievement("hello","初次见面","启用一次桌宠或光标",a=>a.Value("sessions")>0),
        new Achievement("all","大艺术家","遇见全部动作",a=>a.PosesSeen()==knownActions.Length),
        new Achievement("cool","停不下来","完成一次滚轮连翻 · 墨镜",a=>a.Value("comboCount")>0,"墨镜"),
        new Achievement("sample","采集春天","第一次中键取色",a=>a.Value("picks")>0),
        new Achievement("director","小导演","保存一段 GIF",a=>a.Value("gifs")>0),
        new Achievement("palette","调色师","尝试换色 · 限定毛色",a=>a.Value("customTries")>0,"限定毛色"),
        new Achievement("style","搭配新手","佩戴一件配饰",a=>a.Value("dressTries")>0),
        new Achievement("crew","新朋友","认识三位伙伴",a=>a.PartnersSeen()>=3),
        new Achievement("family","大家庭","认识全部伙伴",a=>a.PartnersSeen()==a.allCoats.Length),
        new Achievement("week","七日之约","累计陪伴七天",a=>a.Value("days")>=7),
        new Achievement("hour","慢时光","累计陪伴一小时",a=>a.Value("activeMin")+a.activeMs/60000>=60),
        new Achievement("hundred","心有灵犀","累计点击一百次",a=>a.Value("clicks")>=100),
        new Achievement("crown","默契搭档","任一伙伴达到 Lv.3 · 小皇冠",a=>a.allCoats.Any(id=>a.Level(id)>=3),"小皇冠"),
        new Achievement("best","形影不离","任一伙伴达到 Lv.10",a=>a.allCoats.Any(id=>a.Level(id)==10))
    };
    void TrackDay(){
        int today=int.Parse(DateTime.Now.ToString("yyyyMMdd",CultureInfo.InvariantCulture),CultureInfo.InvariantCulture);
        if(Value("lastDay")!=today){stats["lastDay"]=today;Bump("days");}
    }
    readonly HashSet<string> credited=new HashSet<string>();
    int creditTurn;
    void CreditTime(string id,long delta){
        if(credited.Add(id))stats["seen_"+id]=1;
        string key="petMs_"+id;
        long ms=Value(key)+delta;
        if(ms>=60000)Bump("petMin_"+id,(int)(ms/60000));
        stats[key]=(int)(ms%60000);
    }
    void TrackTime(long delta){
        if(delta<=0)return;
        int pets=world!=null&&PetsVisible?roster.Count:0;
        if(pets==0){
            if(WithCursor)CreditTime(coat,delta);
            return;
        }
        // One elapsed millisecond can be credited only once, even in hybrid
        // mode. Rotate remainder milliseconds so each slot gets a fair turn.
        int count=pets+(WithCursor?1:0),extra=(int)(delta%count);
        long share=delta/count;
        creditTurn%=count;
        for(int i=0;i<count;i++){
            string id=i<pets?roster[i].Coat:coat;
            CreditTime(id,share+((i+count-creditTurn)%count<extra?1:0));
        }
        creditTurn=(creditTurn+extra)%count;
    }
    void SendUnlocks(){
        var keys=achievements.Where(item=>Value("ach_"+item.Key)>0).Select(item=>"\""+item.Key+"\"");
        Post("unlocks {\"freeCreate\":"+(freeCreate?"true":"false")+",\"keys\":["+string.Join(",",keys)+"]}");
    }
    void EvaluateGrowth(bool notify){
        bool changed=false;
        foreach(var item in achievements){
            string key="ach_"+item.Key;
            if(Value(key)>0||!item.Earned(this))continue;
            stats[key]=1;changed=true;
            if(notify)rewards.Enqueue((item.Reward==null?"达成 · ":"已解锁 · ")+(item.Reward??item.Name));
        }
        CheckLevel(coat,notify);
        if(world!=null&&PetsVisible)
            foreach(var slot in roster)CheckLevel(slot.Coat,notify);
        if(changed){SendUnlocks();WriteStats();}
    }
    void CheckLevel(string id,bool notify){
        int level=Level(id);
        if(level<=Value("level_"+id))return;
        stats["level_"+id]=level;
        if(level>1&&notify)rewards.Enqueue(labels[id][1]+" · Lv."+level);
    }
    void TickGrowth(long now){
        if(now<growthStamp)return;
        growthStamp=now+1000;
        TrackDay();EvaluateGrowth(true);
        if(rewards.Count==0||now<nextReward||now<breakCooldown||
            (WithCursor&&(paused||state=="sleep")))return;
        Post((WithCursor?"badge 3500 ":"note ")+rewards.Dequeue());nextReward=now+4100;
    }
    string GrowthJson(){
        int level=Level(coat),score=Score(coat);
        int progress=level==10?100:100*(score-milestones[level-1])/(milestones[level]-milestones[level-1]);
        // Names and hints are fixed, authored text, never file contents.
        var items=achievements.Select(item=>"[\""+item.Name+"\",\""+item.Hint+"\","+Value("ach_"+item.Key)+"]");
        return "\"growth\":{\"level\":"+level+",\"percent\":"+progress+",\"minutes\":"+Value("petMin_"+coat)
            +",\"hits\":"+Value("petHits_"+coat)+",\"seen\":"+PartnersSeen()+",\"achievements\":["+string.Join(",",items)+"]}";
    }
}
