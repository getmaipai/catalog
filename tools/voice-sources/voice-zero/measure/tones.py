import os,json,glob,hashlib,numpy as np,soundfile as sf,librosa
R=os.path.expanduser("~/scratch/maipai-weights/voice-library")
out={}
for f in sorted(glob.glob(R+"/voice-zero/clips/*.flac")):
    k=os.path.basename(f); x,sr=sf.read(f,dtype="float32"); x=x.mean(1) if x.ndim>1 else x
    info=sf.info(f); y=librosa.resample(x,orig_sr=sr,target_sr=16000) if sr!=16000 else x
    f0,vf,_=librosa.pyin(y,fmin=65,fmax=500,sr=16000,frame_length=1024)
    v=f0[vf&~np.isnan(f0)]
    hop=512; rms=librosa.feature.rms(y=y,frame_length=1024,hop_length=hop)[0]; db=20*np.log10(rms+1e-8)
    act=db>(db.max()-35); adb=db[act]
    onset=librosa.onset.onset_detect(y=y,sr=16000,hop_length=hop,units="time")
    # syllable-nucleus proxy: peaks of smoothed energy within voiced/active frames
    from scipy.signal import find_peaks
    sm=np.convolve(db,np.ones(3)/3,"same"); pk,_=find_peaks(sm,prominence=3,height=db.max()-30,distance=3)
    dur=len(x)/sr
    sc=librosa.feature.spectral_centroid(y=y,sr=16000,n_fft=1024,hop_length=hop)[0]
    out[k]=dict(file=k,duration_s=round(dur,3),sample_rate=sr,bytes=os.path.getsize(f),sha256=hashlib.sha256(open(f,"rb").read()).hexdigest(),
      median_f0_hz=round(float(np.median(v)),1) if len(v) else None,voiced_frac=round(float(vf.mean()),3),
      rate_nuclei_per_s=round(len(pk)/dur,2),rate_onsets_per_s=round(len(onset)/dur,2),
      mean_rms_db=round(float(adb.mean()),2),energy_std_db=round(float(adb.std()),2),
      spectral_centroid_hz=round(float(sc[act[:len(sc)]].mean()),1))
    print(k,out[k]["median_f0_hz"],out[k]["rate_nuclei_per_s"],flush=True)
json.dump(out,open(R+"/tones_raw.json","w"),indent=1)
