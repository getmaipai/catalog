import sys,os,json,glob
import torch; torch.set_num_threads(4)
import numpy as np, soundfile as sf, librosa
from speechbrain.inference.interfaces import foreign_class
R=os.path.expanduser("~/scratch/maipai-weights/voice-library")
m=foreign_class(source="Jzuluaga/accent-id-commonaccent_xlsr-en-english",pymodule_file="custom_interface.py",classname="CustomEncoderWav2vec2Classifier",savedir=R+"/weights/commonaccent",run_opts={"device":"cpu"})
lab=[k for k,_ in sorted(m.hparams.label_encoder.lab2ind.items(),key=lambda kv:kv[1])]
print("LABELS",lab,flush=True)
out={}
for f in sorted(glob.glob(R+"/voice-zero/clips/*.flac")):
    x,sr=sf.read(f,dtype="float32"); x=x.mean(1) if x.ndim>1 else x
    a=np.clip(librosa.resample(x,orig_sr=sr,target_sr=16000),-1,1)
    with torch.no_grad(): lp=m.classify_batch(torch.tensor(a)[None])[0][0]
    p=lp.cpu().numpy(); p=p/p.sum()
    k=os.path.basename(f); d={l:round(float(v),4) for l,v in zip(lab,p)}
    t=max(d,key=d.get)
    out[k]={"file":k,"top_label":t,"top_prob":d[t],"probs":d}
    print(k,t,d[t],flush=True)
json.dump(out,open(R+"/accent.json","w"),indent=1)
print("ALLDONE")
