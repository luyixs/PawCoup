using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;

// Only a scalar playback peak crosses the COM boundary. The sampling
// thread owns every RCW from acquisition through release.
sealed class AudioMeter : IDisposable {
    enum EDataFlow { eRender=0 }
    enum ERole { eMultimedia=1 }
    [ComImport,Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
    class MMDeviceEnumerator {}
    [ComImport,Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDeviceEnumerator {
        [PreserveSig] int EnumAudioEndpoints(EDataFlow flow,uint mask,out IntPtr devices);
        [PreserveSig] int GetDefaultAudioEndpoint(EDataFlow flow,ERole role,out IMMDevice device);
    }
    [ComImport,Guid("D666063F-1587-4E43-81F1-B948E807363F"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDevice {
        [PreserveSig] int Activate(ref Guid iid,uint context,IntPtr parameters,
            [MarshalAs(UnmanagedType.Interface)] out IAudioMeterInformation meter);
        [PreserveSig] int OpenPropertyStore(uint access,out IntPtr store);
        [PreserveSig] int GetId([MarshalAs(UnmanagedType.LPWStr)] out string id);
    }
    [ComImport,Guid("C02216F6-8C67-4B5B-9D00-D008E73E0064"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioMeterInformation {
        [PreserveSig] int GetPeakValue(out float peak);
    }
    readonly object signal=new object();
    volatile bool stopped;
    volatile float beat;
    public float Beat {get{return stopped?0:beat;}}
    public AudioMeter(){
        var thread=new Thread(Sample){IsBackground=true,Name="PawCoup playback meter"};
        thread.SetApartmentState(ApartmentState.MTA);
        thread.Start();
    }
    public void Dispose(){
        lock(signal){stopped=true;Monitor.PulseAll(signal);}
    }
    void Wait(int ms){
        lock(signal){if(!stopped)Monitor.Wait(signal,ms);}
    }
    static void Release(object value){
        if(value==null)return;
        try{Marshal.ReleaseComObject(value);}
        catch(InvalidComObjectException){}
    }
    void Sample(){
        while(!stopped){
            object source=null;
            try{
                source=new MMDeviceEnumerator();
                Listen((IMMDeviceEnumerator)source);
            }catch(Exception){
                // Driver and activation errors must stay local to this optional effect.
            }
            finally{beat=0;Release(source);}
            Wait(2400); // No audio service, remote session, or unplugged device.
        }
    }
    void Listen(IMMDeviceEnumerator source){
        IAudioMeterInformation meter=null;
        var clock=Stopwatch.StartNew();
        long refresh=0,lastPulse=-1000,lastSound=-1000;
        int sustained=0;
        float average=0,previous=0;
        string endpoint=null;
        try{
            while(!stopped){
                long now=clock.ElapsedMilliseconds;
                // A new default can leave the old endpoint fully functional.
                if(now>=refresh){
                    refresh=now+1500;
                    IMMDevice device=null;
                    try{
                        string id;
                        if(source.GetDefaultAudioEndpoint(EDataFlow.eRender,ERole.eMultimedia,out device)!=0||
                            device==null||device.GetId(out id)!=0||string.IsNullOrEmpty(id))return;
                        if(id!=endpoint){
                            Release(meter);meter=null;
                            beat=average=previous=0;sustained=0;
                            var iid=typeof(IAudioMeterInformation).GUID;
                            const uint CLSCTX_ALL=23;
                            if(device.Activate(ref iid,CLSCTX_ALL,IntPtr.Zero,out meter)!=0||meter==null)return;
                            endpoint=id;
                        }
                    }finally{Release(device);}
                }
                float peak;
                if(meter==null||meter.GetPeakValue(out peak)!=0||!(peak>=0&&peak<=1))return;
                if(peak>=0.008f){
                    sustained=Math.Min(8,sustained+1);
                    lastSound=now;
                }else if(now-lastSound>320)sustained=0;
                // Follow the local noise floor and accent fresh attacks only.
                // A single notification or a steady tone should not start a dance.
                if(sustained>=6&&now-lastPulse>=200&&peak>average*1.18f+0.006f&&peak>previous*1.1f){
                    beat=Math.Min(1f,0.35f+(peak-average)/(0.025f+average));
                    lastPulse=now;
                }else beat=beat<0.02f?0:beat*0.78f;
                average+=(peak-average)*0.12f;
                previous=peak;
                Wait(now-lastSound>900?250:40);
            }
        }finally{Release(meter);}
    }
}
