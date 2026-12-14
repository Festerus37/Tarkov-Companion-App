# Builds src/lib/map/marketData.ts input (market.json) from the per-map market-check files.
# D points at the project's market-check folder; run, then paste market.json into marketData.ts.
import json
D='/mnt/project-files/tarkov/market-check/'
L=lambda f: json.load(open(D+f))
def pts(a, y=None, lvl=None):
    out=[]
    for p in a:
        if isinstance(p,dict): p=p['pos']+([p['deck']] if 'deck' in p else [])
        x,z=round(p[0],1),round(p[1],1)
        yy=None
        if len(p)>2 and lvl: yy=lvl(p[2])
        elif y is not None: yy=y
        out.append([x,z] if yy is None else [x,z,yy])
    return out
num=lambda v: v
M={}
c=L('customs.json')
M['customs']=dict(spawns=dict(pmc=pts(c['pmc_spawns']),scav=pts(c['scav_spawns']),sniper=pts(c['sniper_spawns']),cultist=pts(c['cultist_spawns'])),
 bosses=[dict(p=p,boss=b) for p,b in zip(pts(c['boss_spawns']),['Goons (Knight, Big Pipe, Birdeye)','Reshala','Reshala','Reshala','Reshala','Reshala'])],
 hideExtracts=[['RUAF Roadblock','pmc'],['Old Road Gate','scav'],['RUAF Roadblock','scav'],['Sniper Roadblock','scav'],['Factory Shacks','scav'],['Warehouse 4','scav'],['Passage Between Rocks','scav']],
 alsoScav=["Smugglers' Bunker (ZB-1012)","Smugglers' Boat"])
f=L('factory.json')
M['factory']=dict(spawns=dict(pmc=pts(f['pmc_spawns'],lvl=num),scav=pts(f['scav_spawns'],lvl=num),cultist=pts(f['cultist_spawns'],lvl=num)),
 bosses=[dict(p=p,boss='Tagilla') for p in pts(f['boss_spawns'],lvl=num)], hideExtracts=[['Gate 2','pmc']])
M['night-factory']=dict(M['factory']); M['night-factory'].pop('hideExtracts')
i=L('interchange.json')
M['interchange']=dict(spawns=dict(pmc=pts(i['pmc_spawns'],lvl=num),scav=pts(i['scav_spawns'],lvl=num)),
 bosses=[dict(p=p,boss=b) for p,b in zip(pts(i['boss_spawns'],lvl=num),['Tagilla','Killa','Killa','Killa','Killa','Killa'])],
 hideExtracts=[['Hole in the Fence','pmc']], addExtracts=[dict(name="Smugglers' Tunnel",faction='scav',p=[-136,-177])])
g=L('ground-zero.json')
M['ground-zero']=dict(spawns=dict(pmc=pts(g['pmc_spawns']),scav=pts(g['scav_spawns']),sniper=pts(g['sniper_scavs']),cultist=pts(g['cultist_spawns'])),
 bosses=[], hideExtracts=[['UN Roadblock',None],['Pinewood Basement (Co-Op)',None],['Scav Bunker','scav']],
 moveExtracts=[dict(name='Mira Ave (Flare)',p=[222.1,-8.5])], alsoScav=['Tartowers Sales Office'])
M['ground-zero-21']=dict(spawns=M['ground-zero']['spawns'],moveExtracts=M['ground-zero']['moveExtracts'],alsoScav=['Tartowers Sales Office'])
w=L('woods.json')
M['woods']=dict(spawns=dict(pmc=pts(w['pmc_spawns']),scav=pts(w['scav_spawns']),sniper=pts(w['sniper_scavs']),cultist=pts(w['cultist_spawns'])),
 bosses=[dict(p=pts([w['boss_spawns'][0]])[0],boss='Goons (Knight, Big Pipe, Birdeye)'),dict(p=pts([w['boss_spawns'][1]])[0],boss='Shturman')],
 alsoScav=['Railway Bridge to Tarkov'])
s=L('shoreline.json')
M['shoreline']=dict(spawns=dict(pmc=pts(s['pmc_spawns']),scav=pts(s['scav_spawns']),sniper=pts(s['sniper_scavs']),cultist=pts(s['cultist_spawns'])),
 bosses=[dict(p=p,boss=b) for p,b in zip(pts(s['boss_spawns']['positions']),['Sanitar','Sanitar','Sanitar','Goons (Knight, Big Pipe, Birdeye)','Sentries','Sanitar'])],
 hideExtracts=[['CCP Temporary','pmc'],['Rock Passage','pmc'],dict(near=[-214,-362],faction='pmc'),['Svetliy Dead End','scav'],['Ruined House Fence','scav']],
 alsoScav=['Mountain Bunker'], hideTransits=[[-966,374]])
r=L('reserve.json')
B=-10
M['reserve']=dict(spawns=dict(pmc=pts(r['pmc_spawns']['main'])+pts(r['pmc_spawns']['bunker'],y=B),scav=pts(r['scav_spawns']['main'])+pts(r['scav_spawns']['bunker'],y=B),
 raider=pts(r['raider_spawns']['main'])+pts(r['raider_spawns']['bunker'],y=B)),
 bosses=[dict(p=p,boss='Glukhar') for p in pts(r['boss_spawns']['main'])+pts(r['boss_spawns']['bunker'],y=B)], alsoScav=['Exit to Woods'])
l=L('lighthouse.json')
M['lighthouse']=dict(spawns=dict(pmc=pts(l['pmc_spawns']),scav=pts(l['scav_spawns']),rogue=pts(l['rogue_spawns'])),
 bosses=[dict(p=p,boss=b) for p,b in zip(pts(l['boss_spawns']),['Goons (Knight, Big Pipe, Birdeye)','Goons (Knight, Big Pipe, Birdeye)','Goons (Knight, Big Pipe, Birdeye)','Zryachiy'])],
 addExtracts=[dict(name='Road to Military Base V-Ex',faction='pmc',p=[-358.2,-783.9])], alsoScav=['Passage by the Lake'],
 moveExtracts=[dict(name='Path to Shoreline',faction='pmc',p=[-340.5,-143.3])], moveTransits=[dict(near=[-338,-166],p=[-301.8,-139.7])])
st=L('streets.json')
M['streets-of-tarkov']=dict(spawns=dict(pmc=pts(st['pmc_spawns']),scav=pts(st['scav_spawns']),sniper=pts(st['sniper_scavs'])),
 bosses=[dict(p=p,boss=b) for p,b in zip(pts(st['boss_spawns']),['Kollontay','Kollontay','Kaban','Kaban'])],
 hideExtracts=[dict(near=[211,82],faction='pmc'),['Basement Entrance','scav']], alsoScav=["Smugglers' Basement"])
lab=L('the-lab.json')
lv={'basement':-3,'main':1,'level2':5,'level 2':5,'second':5}
M['the-lab']=dict(spawns=dict(pmc=pts(lab['pmc_spawns'],lvl=lambda v: lv.get(str(v).lower(),1))))
M['the-labyrinth']=dict(bosses=[dict(p=[0,27,0],boss='Tagilla')])
t=L('terminal.json')
M['terminal']=dict(spawns=dict(bd=pts(t['black_division_spawns']),scav=pts(t['scav_spawns'])),
 bosses=[dict(p=pts([t['boss_spawns'][0]])[0],boss='Random boss',note='One random boss: Sanitar, Glukhar, Killa, Reshala or Tagilla')],
 addExtracts=[dict(name='Zubr Boat',faction='pmc',p=t['extracts']['add']['Zubr Boat (PMC)'])])
ib=L('icebreaker.json')
dy={0:17,1:19.2,2:21,3:23.7,7:36}
ibp=lambda a:[[round(p['pos'][0],1),round(p['pos'][1],1),dy[p['deck']]] for p in a]
M['icebreaker']=dict(spawns=dict(scav=[],rogue=ibp(ib['rogue_spawns']),bd=ibp(ib['black_division_spawns'])),
 moveExtracts=[dict(name='Helicopter',p=[0,-66,21])],
 bosses=[dict(p=ibp([ib['boss_spawns'][0]])[0],boss='Wedge'),dict(p=ibp([ib['boss_spawns'][1]])[0],boss='Knight')])
print(set(str(p[2]) for p in lab['pmc_spawns']))
open('/tmp/gen/market.json','w').write(json.dumps(M))
print({k:{kk:len(vv) if isinstance(vv,list) else {a:len(b) for a,b in vv.items()} for kk,vv in v.items()} for k,v in M.items()})
