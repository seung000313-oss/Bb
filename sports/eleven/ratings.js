/* Ratings are our game estimates, not official ability / tracking scores.
 * FPL and UCL statistics kept separate; no name-only joins across clubs.
 * Acceleration proxy outside UCL is labelled as an estimate.
 */
globalThis.SF11Season=(()=>{
'use strict';
const source=globalThis.SF11Stats||{};
// Original game positions by existing stable ID. Scouting hints include a few CC0 coarse records from Wikidata P413.
const hints={"Q53952196":["RB","LB"],"Q27839155":["RB","CB"],"Q97999586":["LB","CB"],"Q118571844":["LB","DM"],"Q56868118":["CB"],"Q110458872":["CB"],"Q25175970":["CB"],"Q27063854":["CB"],"Q135615356":["CB"],"Q63384759":["DM"],"Q58323172":["CM","DM"],"Q30007142":["DM","CM"],"Q17612631":["CM"],"Q16902219":["AM","CM"],"Q28445512":["AM","LW"],"Q96182871":["LW","RW"],"Q47075606":["ST"],"Q27310755":["ST","AM"],"Q59306386":["RW"],"Q66801705":["RW","LW"],"Q130442747":["RW"],"Q96211488":["RB"],"Q113509374":["RB"],"Q21621168":["CB"],"Q44737396":["CB"],"Q120277811":["CB"],"Q111479885":["CB","RB"],"Q130360009":["CB"],"Q139889492":["CM","DM"],"Q73400656":["LB","CB"],"Q50825738":["LB"],"Q118645253":["LB","CM"],"Q105477902":["LB"],"Q104762954":["DM","CM"],"Q122971833":["DM"],"Q96105248":["CM","DM"],"Q701297":["CM"],"Q64736321":["AM","RW"],"Q30729096":["AM","CM","RW"],"Q59209505":["LW","RW"],"Q105956269":["LW","ST"],"Q28967995":["ST"],"Q132307478":["ST"],"Q52990659":["RW","LW"],"Q136668030":["RW"],"Q57242266":["RB"],"Q59065":["RB"],"Q110164175":["RB","CM"],"Q56641599":["RB"],"Q98198106":["LB"],"Q121142176":["LB"],"Q60734582":["CB"],"Q111962649":["CB"],"Q59528545":["CB"],"Q131593074":["CM"],"Q17496370":["DM","RB"],"Q19871581":["DM"],"Q106778648":["CM","AM"],"Q16236700":["CM"],"Q125570083":["CM"],"Q26934107":["LW","AM"],"Q37996874":["AM","RW"],"Q66586702":["LW","RW"],"Q27909737":["RW"],"Q110739094":["RW"],"Q115937989":["RW","LW"],"Q69975567":["ST"],"Q117774884":["LW","ST"],"Q106766809":["ST"],"Q114901851":["ST"],"Q23041943":["RB"],"Q50137347":["RB"],"Q97365426":["LB"],"Q69495231":["LB"],"Q4125587":["CB"],"Q68485418":["CB"],"Q16235643":["CB"],"Q43384100":["CB"],"Q104737263":["DM","RB"],"Q137570377":["ST"],"Q29962926":["DM","CM"],"Q99328435":["DM"],"Q326240":["CM","AM"],"Q10547335":["CM","RW"],"Q520721":["CM","DM"],"Q103312425":["CM"],"Q125376751":["CM"],"Q18637343":["AM","RW"],"Q136338210":["AM"],"Q111366053":["LW","RW"],"Q129088593":["RW"],"Q127257240":["RW","LW"],"Q100144350":["ST","LW"],"Q24050378":["ST"],"Q133462797":["ST"],"Q129084705":["ST"],"Q64010525":["RB","LB"],"Q120668096":["RB"],"Q18637460":["LB"],"Q123479947":["LB"],"Q50398907":["CB"],"Q18157457":["CB","RB"],"Q63067287":["CB"],"Q117277515":["CB"],"Q123149162":["CB"],"Q118957173":["CB"],"Q26212017":["DM","CM"],"Q99296828":["DM"],"Q97630957":["CM"],"Q21264946":["CM","AM"],"Q36696872":["CM"],"Q104784711":["AM","LW"],"Q108067127":["AM"],"Q45034698":["AM","CM"],"Q103845834":["LW","ST"],"Q103417114":["LW"],"Q62269289":["LW","LB"],"Q108000402":["RW","LW"],"Q5022998":["RW"],"Q83639138":["ST"],"Q121602801":["ST"],"Q85038325":["RB"],"Q26719541":["RB","LB"],"Q98561102":["LB"],"Q85928265":["LB"],"Q78218410":["CB"],"Q6536506":["CB"],"Q19968607":["CB","LB"],"Q55813157":["CB"],"Q115162374":["CB"],"Q58767078":["DM","CB"],"Q124734146":["DM"],"Q118791841":["CM","RB"],"Q509489":["CM"],"Q115978703":["CM"],"Q103979811":["CM"],"Q35829599":["CM"],"Q74051767":["AM","ST","LW"],"Q44395063":["LW"],"Q117350353":["LW","RW"],"Q115399505":["RW"],"Q135491767":["RW"],"Q115973968":["ST"],"Q112988067":["ST"],"Q117360254":["ST","AM"],"Q68650133":["ST"],"Q123825412":["RB"],"Q39076401":["RB","DM"],"Q78752401":["RB"],"Q115059438":["LB","CB"],"Q96040600":["LB"],"Q65029821":["CB"],"Q60286976":["CB"],"Q107766903":["CB","LB"],"Q123227962":["CB"],"Q123411792":["CB","RB"],"Q141950721":["CB"],"Q273715":["DM"],"Q87715532":["DM"],"Q108649714":["DM"],"Q107542811":["CM","LB"],"Q99760796":["AM","RW"],"Q61598452":["AM","LW"],"Q111627959":["LW"],"Q140775528":["CM"],"Q30036972":["RW","LW"],"Q123499230":["RW"],"Q115332579":["RW"],"Q64005114":["ST","AM"],"Q188457":["ST"],"Q99352518":["ST"],"Q136678208":["AM"],"Q104733764":["RB"],"Q66124842":["RB"],"Q21572868":["LB"],"Q1678818":["LB"],"Q36999329":["CB"],"Q97059250":["CB"],"Q134547817":["CB"],"Q30729099":["CB","RB"],"Q111805882":["CB"],"Q35554570":["CB"],"coventry-28":["CB"],"coventry-31":["CM"],"Q16236759":["DM"],"Q56292818":["DM"],"Q130337999":["CM","DM"],"Q58754102":["CM"],"Q100144433":["CM"],"Q27995477":["CM"],"Q78488478":["AM","CM"],"Q66107406":["LW","AM"],"Q27107132":["LW"],"Q19787021":["LW","ST"],"Q62085112":["RW"],"Q108703725":["RW","LW"],"Q105062238":["ST"],"Q20932574":["ST"],"Q26251815":["ST","LW"],"Q124219755":["ST"],"Q118206666":["RB","RW"],"Q102292155":["RB"],"Q96943831":["LB"],"Q21621029":["LB"],"Q104784108":["CB"],"Q23887767":["CB"],"Q129404148":["CB"],"Q21286402":["CB","RB"],"Q129796620":["CB","LB"],"Q60839691":["CB"],"Q16300824":["DM"],"Q113488911":["DM","CM"],"Q47490408":["DM"],"Q20039495":["CM","AM"],"Q133920":["CM"],"Q53996595":["CM"],"Q110805295":["RW","AM"],"Q100735281":["LW","RW"],"Q53652291":["LW"],"Q26924482":["RW","ST"],"Q123090257":["RW"],"Q98593672":["RW"],"Q41259115":["ST"],"Q26964668":["ST"],"Q28933132":["ST"],"Q18614641":["RB"],"Q110565461":["RB","CB"],"Q37875995":["LB"],"Q70780349":["CB"],"Q80712":["CB"],"Q6144020":["CB"],"Q123554514":["ST"],"Q5109980":["DM"],"Q61908191":["DM","RB"],"Q83632882":["CM","AM"],"Q104764328":["CM"],"Q99752352":["CM"],"Q129702132":["CM"],"Q88130791":["AM"],"Q16056053":["LW","AM"],"Q123002942":["LW"],"Q115973966":["RW"],"Q66108160":["RW","LW"],"Q116860945":["ST"],"everton-22":["CM"],"Q6298063":["RB","LB"],"Q136221128":["RB"],"Q47170176":["RB","CB"],"Q105681392":["LB"],"Q121943745":["LB","CB"],"Q134513932":["ST"],"Q118473161":["CB"],"Q16063229":["CB"],"Q59938996":["CB","DM"],"Q19898898":["DM","CM"],"Q121982284":["DM"],"barcelona-3":["CM"],"Q108111889":["CM"],"Q66606355":["CM","AM"],"Q20994118":["CM"],"Q117312887":["AM"],"Q19560313":["AM","LW"],"Q28861547":["LW","RW"],"Q45179405":["LW"],"Q113704154":["RW"],"Q109659531":["RW"],"Q125822693":["RW"],"Q19708656":["ST"],"Q56424307":["LW","ST"],"Q63699748":["RB"],"Q18670270":["RB","CM"],"Q65950201":["RB","CB"],"Q122351097":["LB"],"Q23540953":["LB"],"Q20723878":["CB"],"Q28699707":["CB"],"Q14640027":["CB"],"Q30933054":["CB","LB"],"Q134462732":["CB"],"Q135728711":["LW"],"Q13865408":["DM","RB"],"Q121068701":["DM","CM"],"Q111308591":["CM"],"Q137733792":["CM"],"Q137435622":["CB"],"Q134713602":["CM"],"Q96072055":["AM","LW"],"Q98784065":["AM"],"Q130776450":["AM"],"Q28531111":["LW","ST"],"Q59490":["LW","ST"],"Q62050484":["RW","AM"],"Q969725":["ST"],"Q138752701":["CM"],"Q139562854":["ST"],"Q14495103":["RB"],"Q18041089":["RB","LB"],"Q26250297":["LB"],"Q35778151":["LB"],"Q97059010":["CB","LB"],"Q28972640":["CB"],"Q15943423":["CB"],"Q65948590":["CB"],"Q15054978":["DM"],"Q20675980":["DM"],"Q117661592":["CM"],"Q1061904":["CM"],"Q111586862":["CM"],"Q112214607":["CM"],"Q131518757":["AM","CM"],"Q110056642":["LW"],"Q21091691":["LW","CM"],"Q118869601":["RW"],"Q110466658":["RW","AM"],"Q55820249":["AM","CM"],"Q97097982":["ST"],"Q119454675":["CM"],"Q22003774":["RB"],"Q110654763":["RB"],"Q133105064":["RB"],"Q59914064":["LB"],"Q18128628":["LB"],"Q116413058":["CB"],"Q21592164":["CB"],"Q150332":["CB"],"Q18142105":["CB","RB"],"Q117789805":["LW","LB"],"Q116053269":["CB"],"Q56254739":["DM"],"Q113467730":["DM"],"Q97349304":["DM"],"Q98829607":["CM"],"Q119997086":["CM"],"Q112801051":["CM"],"Q48545157":["CM","LB"],"Q126031006":["CM"],"Q111027477":["CM"],"Q17496496":["AM"],"Q18627270":["AM"],"Q27832286":["AM"],"Q105482087":["LW","RW"],"Q131826846":["LW"],"Q107294602":["RW"],"Q98777530":["RW"],"Q16239659":["ST"],"Q62209358":["ST","RW"],"Q124260632":["ST"],"Q19356677":["RB"],"Q131366878":["RB","RW"],"Q60194671":["LB"],"Q33129919":["CB"],"Q21621180":["CB"],"Q66685109":["CB"],"Q19345715":["CM","DM"],"Q56331751":["CB","RB"],"Q27908084":["DM"],"Q26924424":["DM"],"Q27915090":["CM"],"Q19594166":["CM"],"Q87447048":["CM"],"Q85872272":["AM","LW"],"Q101310788":["AM","CM"],"Q106916429":["LW"],"Q27990906":["LW","ST"],"Q57078908":["LW"],"Q105812639":["RW"],"Q116464263":["RW"],"Q110086287":["RW"],"Q40451970":["ST","AM"],"Q117089936":["ST"],"Q13467456":["ST"],"Q56223640":["RB"],"Q26251403":["RB","LB"],"Q29318963":["LB"],"Q55865078":["LB"],"Q106620882":["CB"],"Q47658470":["CB"],"Q47088780":["CB"],"Q18637339":["CB","RB"],"Q26250324":["DM","CB"],"Q66712655":["DM","CM"],"Q66433945":["DM"],"Q28542599":["CM"],"Q27920148":["CM"],"Q33129609":["AM","RW"],"Q55286732":["LW","ST"],"Q116052667":["LW"],"Q30689579":["RW","LW"],"Q2476368":["RW"],"Q19956709":["ST"],"Q39082413":["ST"],"Q107031318":["RB"],"Q121422889":["RW","LW"],"Q67198835":["RB","RW"],"Q110874376":["LB"],"Q22005877":["LB"],"Q112791108":["LB"],"Q17505113":["CB","RB","LB"],"Q133903":["CB"],"Q124283398":["CB"],"Q126361834":["CB"],"Q56332606":["CB"],"Q10526787":["DM"],"Q56257870":["DM","CM"],"Q30134278":["CM","AM"],"Q33297140":["CM","AM"],"Q123367931":["CM"],"Q118767830":["CM"],"Q94699949":["AM","LW"],"Q28801927":["LW","ST"],"Q99670930":["LW","RW"],"Q131466230":["LW"],"Q26704703":["RW"],"Q118725657":["RW"],"Q23759917":["ST"],"Q100602910":["ST","LW"],"Q118724922":["ST"],"Q26255506":["RB","LB"],"Q26266244":["RB","CB"],"Q134017281":["RB"],"Q121903982":["LB"],"Q93563":["LB","CB"],"Q119971486":["LB"],"Q26259982":["CB"],"Q165772":["CB"],"Q30881092":["CB","LB"],"Q112039295":["CB"],"Q130319703":["CB"],"Q130564681":["CB"],"Q142063304":["CB"],"Q113472432":["DM","CM"],"Q27960175":["DM"],"Q106171073":["CM"],"Q14327453":["CM","AM"],"Q114703020":["CM"],"Q129631946":["CM"],"Q137384640":["CM"],"Q38000669":["AM"],"Q4979316":["AM","CM"],"Q35831063":["LW","AM"],"Q22951255":["LW","ST"],"Q72603655":["RW","AM"],"Q49561427":["RW","ST"],"Q117207006":["RW"],"Q65675442":["ST","AM"],"Q65950315":["ST"],"Q107930811":["RB","LB"],"Q65948595":["RB"],"Q110487162":["LB"],"Q56183905":["CB"],"Q673691":["CB"],"Q87268125":["CB"],"Q129887028":["CM"],"Q5213217":["CB","LB"],"Q106625792":["DM","CM"],"Q20047360":["CM","LW"],"Q135891358":["CM"],"Q40471152":["CM"],"Q63228677":["CM"],"Q118780753":["CM"],"Q117041294":["LW","ST"],"Q27974879":["LW","RW"],"Q106805131":["RW","LW"],"Q15622117":["RW"],"Q28101965":["ST","LW"],"Q111464601":["ST"],"Q125805788":["ST"],"Q56703599":["RB"],"Q20730338":["RB","LB"],"Q115751484":["RB"],"Q72921909":["LB","RB"],"Q96678379":["LB"],"Q116753805":["CB"],"Q118220069":["CB"],"Q123383036":["CB"],"Q23887939":["CB"],"Q27832634":["DM"],"Q28794002":["DM","RB"],"Q29419531":["CM"],"Q20190657":["CM"],"Q28147578":["AM"],"Q108653498":["AM","RW"],"Q42396622":["LW"],"Q61439485":["RW","LW"],"Q74548":["ST"],"Q65030995":["ST","LW"],"Q70068408":["ST","LW"],"Q99584177":["ST"],"Q26932598":["RB"],"Q96396963":["LB"],"Q72648":["LB"],"Q112604843":["CB","LB"],"Q39230":["CB"],"Q99360090":["CB"],"Q87767569":["CB"],"Q18924954":["CB","LB"],"Q134608954":["CB"],"Q66818509":["DM","CM"],"Q113551733":["CM"],"Q111280241":["CM","RB"],"Q18637930":["CM"],"Q124175192":["CM","AM"],"Q135482672":["CM"],"Q108910786":["RW","AM"],"Q61780902":["LW"],"Q113515004":["LW"],"Q112170256":["RW","AM"],"Q136388359":["RW"],"Q20851003":["ST","RW"],"Q44297797":["ST","LW"],"Q27569376":["RB","DM"],"Q19882816":["RB"],"Q22082505":["LB","CB"],"Q110001765":["LB"],"Q23884186":["LB"],"Q122583363":["CB"],"Q29950055":["CB","RB"],"Q112184628":["CB"],"Q30301454":["CB"],"Q96755":["CB"],"Q136951307":["CM"],"Q46951844":["DM","CB"],"Q62960177":["CM","LB"],"Q19509544":["CM","RB"],"Q15521306":["CM"],"Q135682148":["CM"],"Q66241169":["AM","CM"],"Q108159340":["AM","RW"],"Q28973866":["LW","RW"],"Q42728914":["RW","LW"],"Q26973015":["RW","AM"],"Q133698867":["RW"],"Q21621995":["ST","LW"],"Q110644260":["ST"],"Q124636010":["ST"],"Q2036160":["RB"],"Q20745071":["RB","CB"],"Q110425651":["RB"],"Q135855436":["LB"],"Q24451748":["LB","CB"],"Q28868192":["CB"],"Q56588154":["CB"],"Q16236417":["CB"],"Q41800131":["CB"],"Q67853785":["CB","LB"],"Q112112992":["DM"],"Q514427":["DM","CM"],"Q16229852":["CM"],"Q108924143":["CM"],"Q64009974":["CM","AM"],"Q113133054":["LW"],"Q116077683":["AM"],"Q109301509":["LW"],"Q121032499":["LW"],"Q113510254":["RW","LW"],"Q137796970":["RW"],"Q57456997":["ST"],"Q58484930":["ST","LW"],"Q136525746":["ST"],"Q117866426":["ST"],"Q44080929":["RB"],"Q15915040":["LB"],"Q73825355":["LB"],"Q21620666":["CB"],"Q23413053":["CB"],"Q66828825":["CB"],"Q93555":["CB","LB"],"Q69812902":["CB","LB"],"Q114826394":["DM","RB"],"Q43402334":["DM","CM"],"Q18817134":["DM"],"Q44737408":["CM"],"Q115371638":["CM"],"Q114870703":["CM","AM"],"Q65925174":["AM","LW"],"Q17517177":["AM"],"Q59914139":["AM","RW"],"Q108106700":["LW","ST"],"Q28065104":["LW","ST"],"Q58494476":["LW"],"Q113464781":["LW"],"Q99485542":["RW","LW"],"Q56877051":["RW"],"Q20806743":["ST","LW"],"Q18336397":["ST"],"Q19665907":["GK"],"Q3195361":["GK"],"Q56249966":["GK"],"Q20830808":["GK"],"Q16200385":["GK"],"Q5879014":["GK"],"Q98431212":["GK"],"Q348813":["GK"],"Q42317168":["GK"],"Q97059231":["GK"],"Q67498669":["GK"],"Q218937":["GK"],"Q130279495":["GK"],"Q64627435":["GK"],"Q107863326":["GK"],"Q104761621":["GK"],"Q98682558":["GK"],"Q127932393":["DM"],"Q509809":["GK"],"Q98925668":["GK"],"Q3275904":["GK"],"Q98970365":["GK"],"Q113515002":["GK"],"Q86218147":["GK"],"Q16000020":["GK"],"Q107985580":["GK"],"Q5216541":["GK"],"coventry-29":["GK"],"Q28059260":["GK"],"Q21061926":["GK"],"Q17064018":["GK"],"Q13014035":["GK"],"Q59913688":["GK"],"Q27139397":["GK"],"Q110258306":["GK"],"Q188997":["GK"],"Q18207229":["GK"],"Q107365":["GK"],"Q60340":["GK"],"Q137509520":["GK"],"bayern-21":["GK"],"Q116752839":["GK"],"Q134926727":["GK"],"Q137716242":["GK"],"Q309966":["GK"],"Q2070900":["GK"],"fulham-26":["GK"],"Q313089":["GK"],"Q17496506":["GK"],"Q67228775":["GK"],"Q60733809":["GK"],"Q1173879":["GK"],"Q18387424":["GK"],"Q42913004":["GK"],"Q107985608":["GK"],"Q17124764":["GK"],"leeds-16":["GK"],"Q18237361":["GK"],"Q99529077":["GK"],"Q20127322":["GK"],"Q112503285":["GK"],"Q115145113":["GK"],"Q98100512":["GK"],"Q1730695":["GK"],"Q357912":["GK"],"Q134080600":["GK"],"Q15999945":["GK"],"Q100271491":["GK"],"Q133248014":["GK"],"Q6767750":["GK"],"Q66685965":["GK"],"Q6792066":["GK"],"Q70276774":["GK"],"Q98102459":["GK"],"Q126325871":["GK"],"Q36371294":["GK"],"Q139845276":["RW"],"psg-36":["GK"],"psg-37":["GK"],"Q73360":["GK"],"Q27342447":["GK"],"Q7519380":["GK"],"Q122789696":["GK"],"Q140986989":["DM"],"Q74222613":["GK"],"Q124647398":["GK"],"Q510401":["GK"],"Q107316392":["GK"],"Q123150301":["CB"],"Q132719377":["CB"],"Q130360244":["LB"],"Q115814681":["ST"],"Q125918322":["AM"],"Q125179502":["LW"],"Q105789835":["RW"],"Q125676489":["ST"],"Q106860208":["AM"],"Q133455007":["AM","RW"]};
// 08 Dec 2026: official PL report 4737123, unique sprint peaks and team efforts per 90.
const peakPL={"Q27974879":36.21,"Q106805131":36.2,"Q111464601":36.1,"Q99670930":35.93,"Q69812902":35.84,"Q52990659":35.74,"Q103845834":35.65,"Q116860945":35.5,"Q110466658":35.46,"Q30036972":35.42,"Q127257240":35.38,"Q49561427":35.36,"Q131826846":35.28,"Q66124842":35.27,"Q113510254":35.14,"Q115937989":35.14,"Q60194671":34.96,"Q110458872":34.83,"Q30689579":34.76,"Q118206666":34.32,"Q61439485":34.07,"Q115978703":33.88},clubRuns={"LIV":119.35,"NEW":111.09,"BRE":109.71,"IPS":107.56,"BOU":106.69,"CHE":104.64,"LEE":106.83,"SUN":102.52,"HUL":102.36,"TOT":102.31,"ARS":100.19,"NFO":100.19,"MUN":98.18,"FUL":98.48,"BHA":97.85,"EVE":95.51,"AVL":95.6,"MCI":96.12,"COV":92.9,"CRY":90.58};
// FPL rows matched but without playing time: distinct from unknown IDs.
const noMinutes=new Set(["Q56249966","Q16200385","Q50825738","Q5879014","Q139889492","Q57242266","Q348813","Q42317168","Q97059231","Q123150301","Q99328435","Q130279495","Q132719377","Q36696872","Q107863326","Q108067127","Q104761621","Q117277515","Q125179502","Q121602801","Q118957173","Q44395063","Q115973968","Q509809","Q68650133","Q141478491","Q111627959","Q98970365","Q123227962","Q141950721","Q16000020","Q19787021","Q1678818","Q5216541","Q35554570","Q58754102","coventry-31","Q47490408","Q21061926","Q59913688","Q27139397","Q123554514","Q15054978","Q2070900","Q313089","Q116413058","Q98829607","Q17496506","Q113467730","Q112801051","Q18627270","Q27832286","Q60733809","Q27915090","Q1173879","Q101310788","Q17124764","leeds-16","Q115492364","Q10526787","Q107031318","Q126361834","Q100602910","Q99529077","Q20127322","Q112791108","Q112503285","Q118724922","Q115145113","Q1730695","Q357912","Q27960175","Q129631946","Q137384640","Q119971486","Q142063304","Q15999945","Q133248014","Q6767750","Q66685965","Q70276774","Q115751484","Q16229852","Q74222613","Q141915569","Q65925174","Q113464781","Q510401","Q107316392"]);
const stats=['speed','pass','shot','def','control','fitness'];
const slots=['GK','LB','CB','CB','RB','DM','CM','CM','LW','ST','RW'];
const group=['GK','DF','DF','DF','DF','MF','MF','MF','FW','FW','FW'];
const clip=(n,a,b)=>Math.max(a,Math.min(b,n)), round=n=>Math.round(clip(n,45,95));
const base={
 GK:[57,66,45,71,62,69],DF:[70,66,51,72,66,69],MF:[70,72,62,62,72,71],FW:[75,65,72,48,71,66]
};
const weights={
 GK:[.04,.16,0,.64,.11,.05],DF:[.13,.13,.01,.49,.12,.12],
 MF:[.12,.31,.1,.11,.23,.13],FW:[.20,.11,.37,.01,.23,.08]
};
function overall(p,kind=p.pos){return Math.round(weights[kind].reduce((n,w,i)=>n+w*p[stats[i]],0))}
function rate(p,r){
 const role=p.pos,k=role==='GK',d=role==='DF',f=role==='FW',m=role==='MF';
 let [speed,pass,shot,def,control,fitness]=base[role];
 let confidence=0;
 if(r?.min>0){
  const u=r.comp!=='PL', minutes=r.min, fraction=clip(minutes/(u?540:1350),0,1), q=minutes/90;
  const shrink=minutes/(minutes+(u?215:380)), per=(key,top=20)=>clip((+r[key]||0)/q,0,top);
  confidence=shrink;
  // 0 minutes always stays on a positional prior. Starts and minutes are not a speed measurement.
  const usage=Math.sqrt(fraction), established=(usage-.46)*8;
  const g=per('g',1.4), a=per('a',1), shots=per('at',7), threat=u?shots*.23:per('th',100)/47;
  const finishing=u?.64*g+.36*shots*.145:.56*g+.44*per('xg',1.25);
  const vision=u?(.8*a+.2*(r.acc?clip((r.acc-70)/60,0,.45):0)):(.33*a+.47*per('xa',.7)+.2*per('cr',80)/98);
  const stops=u?per('rec',12)*.88+per('tk',5)*1.1:per('ci',12)*.7+per('rec',12)*.57+per('tk',6);
  const link=Number.isFinite(r.acc)?clip((r.acc-(k?69:f?77:82))*.66,-5,10):0;
  fitness+=usage*16-2+shrink*(u&&r.km?clip((per('km')-10.5)*2,-3,6):u?0:Math.min(3,(r.st||0)/5));
  if(k){
    const saves=(r.sv||0), faced=saves+(r.ga||0), saved=(saves+6.5)/(faced+10);
    const net=clip((r.xga!=null?(r.xga-r.ga)/q:1.3-per('ga',6)),-1,1);
    def+=established+4+shrink*(clip((saved-.65)*58,-14,14)+net*5+per('cs',1)*6);
    control+=established+shrink*((saved-.62)*25+per('sv',7))+(u?2:0);
    pass+=established+shrink*(link+per('rec',16)*.38);
    speed+=established+shrink*per('sv',7)*1.25;
  }else{
    const pace=u&&r.pace>0?clip((r.pace-30)*2.5,-6,13):clip(6.8*threat+per('rec',10)*.8+vision*6,0,16);
    speed+=established+shrink*pace;
    shot+=established+shrink*clip(finishing*(f?32:m?48:44)+threat*(f?3:5),0,31);
    pass+=established+shrink*clip(vision*(f?34:42)+link+per('rec',10)*.33,-4,25);
    def+=established+shrink*clip((stops-(d?4:m?3:1))*2.15+(d?per('cs',1)*6:0),-4,22);
    control+=established+shrink*clip(vision*13+threat*8.7+link*.8+finishing*6,0,23);
  }
 }
 // A top-speed observation is a ceiling clue, not a time trial. Short games do not
 // downrate the player merely because he never had room for a full sprint.
 const observed=peakPL[p.id]??r?.pace,elapsed=peakPL[p.id]?500:r?.paceMin??r?.min??0;
 const recordForSpeed=observed&&observed>=26&&observed<40&&role!=='GK'?
    {value:observed,event:peakPL[p.id]?'PL':r?.paceComp||r?.comp,url:peakPL[p.id]?'https://www.premierleague.com/en/news/4737123/who-are-the-fastest-premier-league-players-of-202627-season-so-far':
      'https://www.uefa.com'+(r?.paceURL||r?.url||'/')}:null;
 if(recordForSpeed){
   const weight=observed>=34?.91:Math.min(.79,elapsed/(elapsed+185));
   const tracking=clip(80+(observed-32)*3.45,62,96);
   speed=speed*(1-weight)+weight*tracking;
 }
 const o={...p,jobs:hints[p.id]||[],peak:recordForSpeed,speed:round(speed),pass:round(pass),shot:round(shot),def:round(def),control:round(control),fitness:round(fitness),record:r||null,recordState:r?'played':noMinutes.has(p.id)?'zero':'missing',confidence};
 o.ovr=overall(o);
 return o;
}
const styles={
 // Umbro-style split, sash, stripes etc. are original geometry, not team marks.
 ARS:['#d92740','#fffaf2','#f8f7f2','sleeve'],MCI:['#7dcbfb','#f9fafe','#f7fcff','cuff'],BOU:['#d52942','#14151e','#101217','stripe'],
 AVL:['#931f49','#72c1ee','#eff4ff','sleeve'],BRE:['#d62541','#faf7ec','#151821','stripe'],BHA:['#1673cf','#ffffff','#236ad9','stripe'],
 CHE:['#1d4fff','#f5ebdc','#123abd','cuff'],COV:['#88d8f9','#24568c','#72c6f3','sash'],CRY:['#154fb7','#ec263b','#1746a0','stripe'],
 EVE:['#1248c5','#fff','#f4f6f7','cuff'],BAR:['#182b95','#cb2449','#162469','stripe'],BAY:['#d32c36','#ffcfd3','#c21b25','lines'],
 FUL:['#f6f4ec','#161d23','#191e20','sleeve'],HUL:['#f6ad19','#161515','#151419','stripe'],IPS:['#155cd8','#fff','#eef8ff','sleeve'],
 LEE:['#fbfcf3','#ebce39','#faf8ee','lines'],LIV:['#d71933','#fff2e4','#bf0f21','cuff'],MUN:['#e3292e','#18181c','#f7f7f5','cuff'],
 NEW:['#131b28','#f8f9fc','#141a23','stripe'],NFO:['#e41f35','#ece8dc','#ffffff','cuff'],PSG:['#11245f','#ee304a','#132860','center'],
 RMA:['#fffffb','#d2af68','#ffffff','lines'],SUN:['#ce243b','#ffffff','#15171f','stripe'],TOT:['#eff4fb','#131c43','#151f42','cuff']
};
function rgb(h){let s=h.slice(1);if(s.length===3)s=s.split('').map(c=>c+c).join('');return [0,2,4].map(i=>parseInt(s.slice(i,i+2),16))}
function dist(a,b){let [r,g,l]=rgb(a),[rr,gg,ll]=rgb(b);return Math.hypot(r-rr,g-gg,l-ll)}
function kits(a,b){
 const one=t=>styles[t.abbr]||[t.color||'#974754','#fff','#112539','cuff'];
 const first=one(a);let second=one(b);
 if(dist(first[0],second[0])<132||(first[3]==='stripe'&&dist(first[1],second[0])<108)||(second[3]==='stripe'&&dist(first[0],second[1])<108)){
  const swap=['#ffec70','#99f2f3','#edf7ff','#19234b'].sort((x,y)=>Math.min(dist(y,first[0]),dist(y,first[1]))-Math.min(dist(x,first[0]),dist(x,first[1])))[0];
  second=[swap,second[0],swap,'sash'];
 }
 return [first,second].map(([main,accent,shorts,pattern])=>({main,accent,shorts,pattern}));
}
// Match roles are game authoring decisions, not official start lists. A shape requires
// a joint solution: a versatile fullback must not occupy the only natural centre-back spot.
const rows={
 '433':['GK','LB','CB','CB','RB','DM','CM','CM','LW','ST','RW'],
 '4231':['GK','LB','CB','CB','RB','DM','DM','AM','LW','ST','RW'],
 '4141':['GK','LB','CB','CB','RB','DM','CM','CM','LM','ST','RM'],
 '343':['GK','LWB','CB','CB','RWB','CB','CM','CM','LW','ST','RW']
};
const equal={LWB:'LB',RWB:'RB',LM:'LW',RM:'RW'},adjacent={
 GK:[],LB:['LWB'],RB:['RWB'],LWB:['LW'],RWB:['RW'],CB:['DM'],
 DM:['CM'],CM:['AM','DM'],AM:['CM'],LM:['LWB','LB'],RM:['RWB','RB'],
 LW:['LM'],RW:['RM'],ST:[]
};
const family={GK:'GK',LB:'DF',RB:'DF',CB:'DF',LWB:'DF',RWB:'DF',DM:'MF',CM:'MF',AM:'MF',LW:'FW',LM:'FW',ST:'FW',RW:'FW',RM:'FW'};
function fit(p,role) {
 const list=p?.jobs||[],simple=equal[role]||role;
 if(!p||!role||(p.pos==='GK')!==(role==='GK'))return -1000;
 if(list[0]===simple)return 4;
 if(list.includes(simple))return 3;
 if(adjacent[role]?.includes(list[0]))return 2;
 return p.pos===family[role]?1:0
}
function rank(p,role){
 const f=fit(p,role);
 if(f<0)return -1000;
 const r=p.record, min=r?.min||0,u=r?.comp==='PL'?1350:540;
 // 4 = primary, 3 = secondary assignment, 2 = nearby job, 1 = same position group.
 const pos=[-42,-16,1,7,13][f]+(f===4&&p.jobs.length===1?(family[role]==='FW'?3.6:1.3):0);
 const skill=role==='GK'?p.def:role==='ST'?p.shot:role==='CB'?p.def:
   role==='DM'?p.def*.55+p.pass*.45:role==='CM'||role==='AM'?p.pass*.7+p.control*.3:
   ['LB','RB','LWB','RWB'].includes(role)?p.speed*.48+p.def*.52:p.speed*.35+p.control*.35+p.shot*.30;
 return pos+p.ovr*.62+skill*.38+(min>0?Math.min(13,(family[role]==='FW'?9:13)*min/u):-88)
}
function assign(pool,shape='433'){
 const jobs=rows[shape]||rows['433'],keeper=pool.filter(p=>p.pos==='GK').sort((a,b)=>rank(b,'GK')-rank(a,'GK'))[0],
   count=1024,dp=new Float64Array(count),paths=new Array(count);
 dp.fill(-1e6);dp[0]=0;paths[0]={};
 for(const p of pool){
  if(p.pos==='GK')continue;
  const scores=jobs.slice(1).map(r=>rank(p,r));
  for(let mask=count-2;mask>=0;mask--){
   if(!paths[mask])continue;
   let room=1023^mask;
   while(room){
    const bit=room&-room,idx=31-Math.clz32(bit),target=mask|bit;
    const score=dp[mask]+scores[idx];room^=bit;
    if(score>dp[target]+1e-8){dp[target]=score;paths[target]={idx:idx+1,p,last:paths[mask]}}
   }
  }
 }
 if(!paths[1023]||!keeper)throw Error('A full team with one goalkeeper is required.');
 const chosen=[keeper];
 for(let step=paths[1023];step.p;step=step.last)chosen[step.idx]=step.p;
 const starters=new Set(chosen.map(p=>p.id));
 return chosen.concat(pool.filter(p=>!starters.has(p.id)).sort((a,b)=>b.ovr-a.ovr))
}
function arrange(t,shape,force=false){
 if(!rows[shape]||t.players.length<11)return t;
 if(force||(!t.manualShape&&t.assignedShape!==shape)){
   t.players=assign(t.players,shape);t.assignedShape=shape;t.manualShape=false;
   t.overall=Math.round(t.players.slice(0,11).reduce((z,p)=>z+p.ovr,0)/11)
 }
 return t
}
function setUp(t){
 const pool=t.players.map(p=>rate(p,source[t.abbr]?.[p.name]));
 const players=assign(pool),preferred=players.slice(0,11),sprint90=clubRuns[t.abbr]||null;
 const mean=(x,y,k)=>preferred.slice(x,y).reduce((m,p)=>m+p[k],0)/(y-x);
 // An inferred game plan, not an assertion about the real coach.
 const pace=mean(8,11,'speed'),mid=mean(5,8,'pass'),ballWin=mean(5,8,'def'),fitness=mean(1,11,'fitness');
 let plan='balanced',shape='433';
 if(sprint90>=108&&fitness>=78){plan='pressure';shape='433'}
 else if(pace>85.8&&mid<87){plan='counter';shape='4231'}
 else if(ballWin>=71.5&&fitness>=81||fitness>83){plan='pressure';shape='343'}
 else if(mid>=83.5){plan='control';shape=mid>87?'433':'4231'}
 else if(pace>=82.5&&mid<81){plan='counter';shape='4141'}
 return {...t,players,sprint90,plan,shape,assignedShape:'433',overall:Math.round(preferred.reduce((sum,p)=>sum+p.ovr,0)/11)};
}
return {stats,slots,group,source,rate,overall,setUp,kits,fit,rank,rows,family,assign,arrange,teams:(globalThis.SF11_ROSTERS?.teams||[]).map(setUp)};
})();


