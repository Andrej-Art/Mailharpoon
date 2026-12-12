import json, collections, sys
sys.path.insert(0,'.'); from metrics import auc, tpr_at
TOOLS=[('Mailharpoon (nur URL, offline)','res_mailharpoon.jsonl'),('scamgate','res_scamgate.jsonl'),('email-guard-mcp','res_email_guard.jsonl'),('ScamShield (Arjun7114)','res_scamshield.jsonl'),('scamcheck (Ctrlanmol)','res_ctrlanmol_scamcheck.jsonl'),('hebrew-scam-shield','res_hebrew_scam_shield.jsonl')]
LV={'safe':0,'suspicious':1,'dangerous':2}
SETS=['phish_openphish_dec','phish_phreshphish_2025','legit_phreshphish_deep','legit_umbrella_tail_home','legit_brand_logins','legit_platform_pages']
res={}
for name,f in TOOLS:
    rows=[json.loads(l) for l in open('data/'+f)]
    for r in rows:
        if 'level' not in r or r['level'] is None: r['level']=LV.get(r.get('verdict'))
    res[name]=rows
print('| Werkzeug | '+' | '.join(SETS)+' |')
for name,rows in res.items():
    cells=[]
    for s in SETS:
        v=[r for r in rows if r['set']==s]
        cells.append(f"{sum(r['level']>=1 for r in v)/len(v):.0%} / {sum(r['level']>=2 for r in v)/len(v):.0%}")
    print(f'| {name} | '+' | '.join(cells)+' |')
print()
print('| Werkzeug | AUC OpenPhish | TPR@1%FPR | TPR@5%FPR | AUC PhreshPhish | Ø ms |')
for name,rows in res.items():
    by=collections.defaultdict(list)
    for r in rows: by[r['set']].append(r['score'])
    neg=by['legit_umbrella_tail_home']+by['legit_phreshphish_deep']
    pos=by['phish_openphish_dec']; pos2=by['phish_phreshphish_2025']
    ms=sum(r.get('ms',0) for r in rows)/len(rows)
    print(f"| {name} | {auc(pos,neg):.3f} | {tpr_at(pos,neg,.01):.0%} | {tpr_at(pos,neg,.05):.0%} | {auc(pos2,neg):.3f} | {ms:.1f} |")
