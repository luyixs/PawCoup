using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;

// Round-trip test for the GIF writer: synthetic indexed frames in, GDI+ decode out.
static class GifTest{
    static int Main(){
        // Exercise packed BGRA at different desktop scales, including a recording smaller than 128px.
        foreach(int size in new[]{96,300}){
            var pixels=new int[size*size];
            for(int i=0;i<pixels.Length;i++)pixels[i]=i<size*size/2?unchecked((int)0xffff0000):unchecked((int)0xff0000ff);
            var raw=System.Runtime.InteropServices.GCHandle.Alloc(pixels,System.Runtime.InteropServices.GCHandleType.Pinned);
            try{
                var indexed=Gif.Capture(raw.AddrOfPinnedObject(),new int[pixels.Length],size);
                if(indexed.Length!=128*128||indexed[0]!=181||indexed[indexed.Length-1]!=6)throw new Exception("BGRA or size");
            }finally{raw.Free();}
        }
        var random=new Random(7);
        var frames=new List<int[]>();
        var delays=new List<int>();
        // web-safe palette indexes: 181=red, 216=white, 6=blue, 0=transparent
        int[] colors={181,216,86,6,181,216};
        for(int f=0;f<6;f++){
            var a=new int[128*128];
            int c=colors[f];
            for(int i=0;i<a.Length;i++){
                int row=i/128;
                bool hole=row>=f*21+5&&row<=f*21+12; // one transparent band per frame, centre stays opaque
                a[i]=hole?0:f==5?random.Next(1,217):c;
            }
            frames.Add(a);delays.Add(80);
        }
        string path=Path.Combine(Path.GetTempPath(),"gif-test.gif");
        using(var s=File.Create(path))Gif.Write(s,frames,delays);
        using(var img=Image.FromFile(path)){
            var dim=new FrameDimension(img.FrameDimensionsList[0]);
            int count=img.GetFrameCount(dim);
            Console.WriteLine("frames="+count+" size="+img.Width+"x"+img.Height+" bytes="+new FileInfo(path).Length);
            if(count!=6||img.Width!=128||img.Height!=128){Console.WriteLine("FAIL geometry");return 1;}
            img.SelectActiveFrame(dim,0);
            var bmp=new Bitmap(img);
            Color t0=bmp.GetPixel(3,0*21+8); // frame 0 band over untouched canvas: transparent
            bmp.Dispose();
            img.SelectActiveFrame(dim,1);
            bmp=new Bitmap(img);
            Color c1=bmp.GetPixel(64,64);
            if(bmp.GetPixel(4,28).A!=0)throw new Exception("Previous pose was not cleared"); // white wins at the centre
            bmp.Dispose();
            Console.WriteLine("frame0 band.a="+t0.A+" frame1 center="+c1);
            img.SelectActiveFrame(dim,3);
            bmp=new Bitmap(img);
            Color c3=bmp.GetPixel(64,64);
            Console.WriteLine("frame3 center="+c3);
            bmp.Dispose();
            bool ok=t0.A==0&&c1.R==255&&c1.G==255&&c1.B==255&&c3.B==255&&c3.R==0&&c3.G==0;
            img.SelectActiveFrame(dim,5);
            using(var noisy=new Bitmap(img)){
                for(int i=0;i<128*128;i+=11){
                    int n=frames[5][i]-1;
                    Color actual=noisy.GetPixel(i%128,i/128);
                    if(n<0?actual.A!=0:actual.R!=n/36*51||actual.G!=(n/6%6)*51||actual.B!=n%6*51)
                        throw new Exception("LZW or palette at "+i);
                }
            }
            Console.WriteLine(ok?"PASS mixed scales, BGRA, disposal, LZW, palette":"FAIL pixels");
            return ok?0:1;
        }
    }
}
