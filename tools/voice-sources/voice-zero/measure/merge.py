import os,json,re,collections,numpy as np
R=os.path.expanduser("~/scratch/maipai-weights/voice-library")
L={r["file"]:r for r in json.load(open(R+"/voice-zero/labels.json"))}
A=json.load(open(R+"/accent.json")); T=json.load(open(R+"/tones_raw.json"))
SHA="490cfbee850a6d409076f477c766f567000a79b6"
# gender: README has none; inferred from median f0 (<158 male, else female), flagged
for k,t in T.items():
    L[k]["gender"]="unknown" if t["median_f0_hz"] is None else "male" if t["median_f0_hz"]<158 else "female"; L[k]["gender_source"]="inferred from median f0 (README has no gender column)" if t["median_f0_hz"] else "whisper clip, no pitch; gender unknown"
json.dump(list(L.values()),open(R+"/voice-zero/labels.json","w"),indent=1)
# accent mapping
US={"us","canada"}; UK={"england","scotland","ireland","wales"}
def readme_group(lbl):
    l=lbl.lower()
    if l.startswith(("american","america","canadian")): return "us"
    if l.startswith(("english","scottish","irish","welsh")) and "mother tongue" not in l: return "british"
    return "other"
def cls_group(top):
    return "us" if top in US else "british" if top in UK else "other"
tag={}
for k,a in A.items():
    lbl=L[k]["accent_label_from_readme"]; rg=readme_group(lbl)
    pg={"us":0,"british":0,"other":0}
    for l,p in a["probs"].items(): pg[cls_group(l)]+=p
    cg=max(pg,key=pg.get); tp=a["top_prob"]
    ver= rg in("us","british") and cg==rg and pg[cg]>=0.6
    tag[k]=dict(file=k,accent=rg,verified=bool(ver),readme_label=lbl,classifier_top_label=a["top_label"],classifier_top_prob=tp,classifier_group=cg,classifier_group_prob=round(pg[cg],4),
      note="" if ver else "accent unverified")
json.dump(tag,open(R+"/accent_tag.json","w"),indent=1)
# tones
th={}
for g in("male","female","unknown"):
    ks=[k for k in T if L[k]["gender"]==g] if g!="unknown" else list(T)
    for m in("median_f0_hz","rate_nuclei_per_s","energy_std_db","spectral_centroid_hz","mean_rms_db"):
        v=[T[k][m] for k in ks if T[k][m] is not None]; th[f"{g}.{m}"]=[round(float(np.percentile(v,33.3)),2),round(float(np.percentile(v,66.7)),2)]
tones={}
for k,t in T.items():
    g=L[k]["gender"]; q=lambda m:th[f"{g}.{m}"]
    lo=lambda m:t[m] is not None and t[m]<=q(m)[0]; hi=lambda m:t[m] is not None and t[m]>=q(m)[1]
    tg=[]
    bright=hi("median_f0_hz") or hi("spectral_centroid_hz")
    if lo("median_f0_hz"): tg.append("deep")
    if bright: tg.append("bright")
    if lo("rate_nuclei_per_s") and lo("energy_std_db"): tg.append("calm")
    elif hi("rate_nuclei_per_s"): tg.append("lively")
    if lo("spectral_centroid_hz") and not bright: tg.append("warm")
    if hi("spectral_centroid_hz") and hi("mean_rms_db"): tg.append("clear")
    if not tg:  # fallback: nearest single tag by strongest tercile signal
        tg.append("calm" if lo("rate_nuclei_per_s") else "lively" if hi("rate_nuclei_per_s") else "clear" if t["spectral_centroid_hz"]>=np.mean(q("spectral_centroid_hz")) else "warm")
    # cap to 3 by priority
    pri=["deep","bright","warm","clear","calm","lively"]; tg=sorted(set(tg),key=pri.index)[:3]
    if "deep" in tg and "bright" in tg: tg.remove("bright")
    tones[k]=dict(**t,tone_tags=tg,readme_tone_notes=[x for x in L[k]["any_notes_from_readme"] if any(w in x.lower() for w in("warm","deep","bright","calm","lively","clear","whisper","child","lisp"))] + ([L[k]["accent_label_from_readme"]] if re.search("whisper|child|lisp",L[k]["accent_label_from_readme"],re.I) else []))
json.dump(dict(thresholds_terciles_by_gender=th,threshold_rules=dict(deep="f0<=33.3pct",bright="f0>=66.7pct or centroid>=66.7pct (drops if deep)",calm="rate<=33.3pct and energy_std<=33.3pct",lively="rate>=66.7pct",warm="centroid<=33.3pct and not bright",clear="centroid>=66.7pct and rms>=66.7pct",fallback="if none, one of calm/lively/clear/warm by rate or centroid",max_tags=3),clips=tones),open(R+"/tones.json","w"),indent=1)
rows=[]
for k in sorted(T):
    rows.append(dict(**{kk:vv for kk,vv in L[k].items() if kk!="any_notes_from_readme"},readme_notes=L[k]["any_notes_from_readme"],**{kk:T[k][kk] for kk in T[k] if kk!="file"},
      accent_classifier=A[k],accent=tag[k]["accent"],accent_verified=tag[k]["verified"],tone_tags=tones[k]["tone_tags"],repo_commit=SHA))
json.dump(rows,open(R+"/analysis.json","w"),indent=1)
c=collections.Counter
V=lambda f:[tag[k][f] for k in tag]
with open(R+"/SUMMARY.txt","w") as f:
    f.write(f"Voice-Zero voices/ data prep, repo OwenTyme/voice-zero commit {SHA}\nClips: {len(T)} (all blob shas match upstream)\n")
    f.write("Gender (inferred from median f0, README has none): "+str(dict(c(L[k]['gender'] for k in T)))+"\n")
    f.write("Accent tag: "+str(dict(c(V('accent'))))+"\nVerified: "+str(dict(c(V('verified'))))+"\n")
    f.write("Accent by verified: "+str(dict(c((tag[k]['accent'],tag[k]['verified']) for k in tag)))+"\n")
    f.write("Tone tags: "+str(dict(c(t for k in tones for t in tones[k]['tone_tags'])))+"\n")
    f.write("Mapping: classifier us+canada=US; england+scotland+ireland+wales=British; all else other. README label prefix American/America/Canadian=us; English/Scottish/Irish/Welsh (not mother-tongue-other)=british; rest other. verified = same group and group prob>=0.6.\n")
    f.write("README format: voices/README.md, markdown table '| Name or Username | File Name | Accent | Source |'; name is '[Name](librivox reader url)'; Source is '[Book, Track N](url)'; no gender, no tone columns; some rows list two files separated by <br/>; 3 clips lack rows; filename typos (alan_davis_drave2, a_janelle_risa.flac.flac, kristin_huges-*).\n")
    f.write("Licence: 'Unless otherwise noted, all files in this repository are under the CC0 license.' and voices/ 'will always hold CC0-licensed samples.'\n")
    for n in("jolie_odell","bill_mosley","ruth_golding","simon_evers"):
        k=n+".flac"; f.write(f"{n}: exists={k in L}; README label={L[k]['accent_label_from_readme']}; classifier={A[k]['top_label']} {A[k]['top_prob']}; accent={tag[k]['accent']} verified={tag[k]['verified']}; tones={tones[k]['tone_tags']}; f0={T[k]['median_f0_hz']}\n")
print(open(R+"/SUMMARY.txt").read())
