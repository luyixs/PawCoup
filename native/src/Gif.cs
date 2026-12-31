using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;

// Minimal GIF89a writer for the "record a clip" feature.
// Frames arrive as 128x128 index arrays (0 = transparent, 1..216 = web-safe palette).
static class Gif {
    const int outN=128;
    public static int[] Capture(IntPtr source,int[] scratch,int n){
        // A recording may span a DPI, scale or cursor-role change.
        int size=outN;
        Marshal.Copy(source,scratch,0,n*n);
        var frame=new int[size*size];
        for(int y=0;y<size;y++){
            int sy=y*n/size;
            for(int x=0;x<size;x++){
                int sx=x*n/size,v=scratch[sy*n+sx];
                int a=(int)((uint)v>>24);
                if(a<48){frame[y*size+x]=0;continue;}
                int r=(v>>16)&255,g=(v>>8)&255,b=v&255;
                if(a<250){ // un-premultiply so translucent edges keep their colour
                    r=Math.Min(255,r*255/a);g=Math.Min(255,g*255/a);b=Math.Min(255,b*255/a);
                }
                frame[y*size+x]=1+(r*6/256)*36+(g*6/256)*6+(b*6/256);
            }
        }
        return frame;
    }
    public static void Write(Stream stream,List<int[]> frames,List<int> delays){
        if(frames.Count==0||frames.Count!=delays.Count||frames.Exists(f=>f.Length!=outN*outN))
            throw new ArgumentException("Invalid recording dimensions or timing");
        int n=outN;
        using(var w=new BinaryWriter(stream,System.Text.Encoding.ASCII,true)){
            w.Write(System.Text.Encoding.ASCII.GetBytes("GIF89a"));
            w.Write((ushort)n);w.Write((ushort)n);
            w.Write((byte)0xF7);w.Write((byte)0);w.Write((byte)0); // GCT 256 colours, background index 0
            var pal=new byte[768];
            // index 0 stays black (transparent marker); web colours live at 1..216 to match Capture()
            for(int i=0;i<216;i++){
                pal[(i+1)*3]=(byte)((i/36)*51);pal[(i+1)*3+1]=(byte)(((i/6)%6)*51);pal[(i+1)*3+2]=(byte)((i%6)*51);
            }
            w.Write(pal);
            w.Write(new byte[]{0x21,0xff,11});
            w.Write(System.Text.Encoding.ASCII.GetBytes("NETSCAPE2.0"));
            w.Write(new byte[]{3,1,0,0,0});
            for(int f=0;f<frames.Count;f++){
                w.Write(new byte[]{0x21,0xF9,4,9}); // Dispose to transparent before the next pose.
                w.Write((ushort)Math.Max(2,(delays[f]+5)/10));
                w.Write(new byte[]{0,0,0x2C}); // terminator, image separator
                w.Write((ushort)0);w.Write((ushort)0);w.Write((ushort)n);w.Write((ushort)n);
                w.Write((byte)0);w.Write((byte)8);
                Lzw(w,frames[f]);
            }
            w.Write((byte)0x3B);
        }
    }
    static void Lzw(BinaryWriter w,int[] idx){
        var output=new List<byte>(idx.Length/2+64);
        long acc=0;int bits=0,cur=9,code=258,prev=idx[0];
        var dict=new Dictionary<long,int>();
        acc=256L;bits=cur; // clear code first
        for(int i=1;i<idx.Length;i++){
            int k=idx[i],v;
            long key=(prev<<8)|k;
            if(dict.TryGetValue(key,out v))prev=v;
            else{
                acc|=(uint)prev<<bits;bits+=cur;
                while(bits>=8){output.Add((byte)(acc&255));acc>>=8;bits-=8;}
                if(code<4096){dict[key]=code;code++;if(code>(1<<cur)&&cur<12)cur++;}
                else{ // table full: emit clear and start over
                    acc|=256L<<bits;bits+=cur;
                    while(bits>=8){output.Add((byte)(acc&255));acc>>=8;bits-=8;}
                    dict.Clear();code=258;cur=9;
                }
                prev=k;
            }
        }
        acc|=(uint)prev<<bits;bits+=cur;
        // The decoder adds an entry on the last data code, before reading the end code.
        if(code==(1<<cur)&&cur<12)cur++;
        acc|=257L<<bits;bits+=cur; // end of information
        while(bits>=8){output.Add((byte)(acc&255));acc>>=8;bits-=8;}
        if(bits>0)output.Add((byte)(acc&255));
        for(int off=0;off<output.Count;off+=255){
            int len=Math.Min(255,output.Count-off);
            var block=new byte[len];output.CopyTo(off,block,0,len);
            w.Write((byte)len);w.Write(block);
        }
        w.Write((byte)0);
    }
}
