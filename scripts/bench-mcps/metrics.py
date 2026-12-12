import json, sys, collections
def load(p): return [json.loads(l) for l in open(p) if l.strip()]
def auc(pos, neg):
    # Mann-Whitney with ties
    allv=sorted([(v,1) for v in pos]+[(v,0) for v in neg]); ranks={}; i=0
    while i<len(allv):
        j=i
        while j<len(allv) and allv[j][0]==allv[i][0]: j+=1
        for k in range(i,j): ranks.setdefault(allv[i][0],(i+j+1)/2)
        i=j
    rp=sum(ranks[v] for v in pos); n1,n0=len(pos),len(neg)
    return (rp-n1*(n1+1)/2)/(n1*n0) if n1 and n0 else float('nan')
def tpr_at(pos,neg,fpr):
    best=0
    for t in sorted(set(pos+neg)):
        f=sum(v>=t for v in neg)/len(neg)
        if f<=fpr: best=max(best,sum(v>=t for v in pos)/len(pos))
    return best
def report(path, name, thresholds):
    rows=load(path); by=collections.defaultdict(list); err=0
    for r in rows:
        if r.get('score') is None: err+=1; continue
        by[r['set']].append(r['score'])
    print(f"\n## {name}  ({len(rows)} rows, {err} errors)")
    print("set".ljust(28)+"".join(f">={t}".rjust(8) for t in thresholds))
    for s,v in sorted(by.items()):
        print(s.ljust(28)+"".join(f"{sum(x>=t for x in v)/len(v):8.1%}" for t in thresholds)+f"   n={len(v)}")
    pos=by['phish_openphish_dec']; neg=by['legit_umbrella_tail_home']+by['legit_phreshphish_deep']
    print(f"OpenPhish-Dez vs. legit(home+deep): AUC {auc(pos,neg):.3f}  TPR@1%FPR {tpr_at(pos,neg,0.01):.1%}  TPR@5%FPR {tpr_at(pos,neg,0.05):.1%}")
    pos2=by['phish_phreshphish_2025']
    print(f"PhreshPhish-phish vs. legit(home+deep): AUC {auc(pos2,neg):.3f}  TPR@1%FPR {tpr_at(pos2,neg,0.01):.1%}")
if __name__=='__main__':
    report(sys.argv[1], sys.argv[2], [float(x) for x in sys.argv[3].split(',')])
