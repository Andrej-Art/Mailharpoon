import json, sys, time, os
B='/tmp/mcpbench'
sys.path[:0]=[f'{B}/odaiameera_scamgate/src', f'{B}/Ctrlanmol_scamcheck', f'{B}/benziRaz_hebrew-scam-shield/src', f'{B}/Arjun7114_scamshield-mcp']
rows=json.load(open(f'{B}/benchmark.json'))
from scamgate.engine import check_url; from scamgate.feeds import FeedIndex
from scamcheck.analyzer import analyze as sc_analyze
from hebrew_scam_shield import analyze as heb
from link_detector import analyze_link
LV={'allow':0,'ask':1,'deny':2,'LIKELY SAFE':0,'SUSPICIOUS':1,'LIKELY SCAM':2,'SCAM':2,'low':0,'suspicious':1,'high':2,'SAFE':0,'DANGEROUS':2}
tools={
 'scamgate': lambda u: (lambda v:(v.risk_score, v.decision.value if hasattr(v.decision,'value') else str(v.decision), [r.rule_id if hasattr(r,'rule_id') else str(r)[:40] for r in v.reasons][:4]))(check_url(u, feeds=FeedIndex())),
 'ctrlanmol_scamcheck': lambda u: (lambda r:(r['score'], r['verdict'], [str(x)[:50] for x in r.get('reasons',[])][:3]))(sc_analyze(u, use_ai='never')),
 'hebrew_scam_shield': lambda u: (lambda r:(r.score, r.level, [x.to_dict().get('code', str(x)[:40]) if hasattr(x,'to_dict') else str(x)[:40] for x in r.reasons][:3]))(heb(u)),
 'scamshield': lambda u: (lambda r:(r['score'], r['risk_level'], [str(s)[:50] for s in r['signals']][:3]))(analyze_link(u)),
}
for name,f in tools.items():
    with open(f'{B}/res_{name}.jsonl','w') as out:
        for r in rows:
            t=time.perf_counter()
            try:
                s,v,why=f(r['url']); out.write(json.dumps({**r,'score':s,'verdict':v,'level':LV.get(v),'ms':round((time.perf_counter()-t)*1000,2),'top':why})+'\n')
            except Exception as e:
                out.write(json.dumps({**r,'score':None,'error':repr(e)[:200]})+'\n')
    print(name,'done',flush=True)
