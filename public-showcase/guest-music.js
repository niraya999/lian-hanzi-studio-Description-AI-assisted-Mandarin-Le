(() => {
'use strict';
const byId = id => document.getElementById(id);
const shell = byId('guestMusic');
if (!shell) return;
const album = byId('guestAlbum'), track = byId('guestTrack'), host = byId('guestEmbed');
const play = byId('guestLoad'), status = byId('guestMusicStatus'), link = byId('guestSong');
const lyrics = byId('guestLyrics'), lines = byId('guestLyricsLines');
const tracklists = [[["ff53e5ce-6406-47e1-9f15-b8ed981b6b3c","那一夜 · That Night"],["aa74fc31-a501-4417-b182-245d2104bc7d","我以為是為你好 · I Thought It Was for Your Good"],["22f91f23-43da-4ea4-bd90-9712664b5454","又搞砸了 · Oops, I Messed Up Again"],["48cc8eb6-a926-4210-8a12-19e7ee5ef22e","還來得及 · There's Still Time"],["4f631319-c6d4-47f4-bf85-3de1c06b3580","回望 · Looking Back"],["ce4f6639-34e8-4e72-803d-993bccc6335c","放過自己 · Learning to Forgive Yourself"],["d1e07045-79dc-4982-8d02-f7325c481477","再相信一次 · To Believe Again"],["24cb6778-063d-4dfd-96fa-3ac572f8a7b5","不再一樣 · No Longer the Same"],["7fed5f39-8499-4d45-a8a4-eaa8a42e31db","如果再相遇 · If We Meet Again"],["d7c22550-209a-4c37-8008-37fad4997f9c","今天真好 · What a Wonderful Day"],["6ad0f967-01a5-410f-b20a-2b090bea037d","請好好生活 · Please, Live Well"]],[["68956bf5-eb54-463a-9e0a-cb789a1b75ed","虛空藏 · 不再重來"],["fd8ab755-e1fa-43c8-9c37-1d85e2c69f56","願，不只是一句話"],["39613a50-dbe8-4a86-81d8-435fd979bf08","我聽見了"],["541f9b40-c3e8-423c-bd3a-35d0fd55fe12","心不退"],["5824b861-d521-4c64-8fe8-f92f62989813","從今天開始"],["bfeedaa9-d07e-4766-aa6f-0b69ea701ee0","還有人在等"],["ed29c4e6-88e2-4de4-b57e-6d57d8f3b9e7","看清"],["4804e126-215b-42ea-b553-a762f45bd475","光一直都在"]],[["a5c8d473-1d4d-4500-b9d8-a10baf8f3595","淇奧"],["c95cd13e-60a8-4c08-8e20-44ff5ba5a78d","日損"],["209fe627-7347-4a05-a7c7-b01375f94fc6","胡蝶夢"],["33bb85fe-3fda-4ad3-a4df-6673ec2ac568","無常"],["df690ceb-940f-467e-a882-10c0a5ab2be0","飲酒·其五"],["646b751f-7700-47ac-8467-ea7bd9df4051","西行 · Journey West"],["ce77a0e4-9381-4f94-a694-b316b0881337","寒山道"]],[["ccc6153e-ebca-468e-9036-a1463f37eb2b","慢慢走 · Walk Slowly"],["a269e46b-41e3-4017-b670-40d339903a02","那年的夏天 · That Summer"],["4108b9e3-4fa9-4266-8e10-0d5f3c1f61bc","回家的路 · The Road Home"],["5412164f-0ad3-4615-ae59-f35d4acd8b04","路過的人 · People Along the Way"],["1d186b3c-6594-4968-8c32-453982493c03","走到這裡 · As Far as We Came"],["09777cc7-127e-4d6b-98ec-841df4f811b9","星光下的約定 · A Promise Under the Stars"],["9066f6dd-fd46-4f1f-b9bf-3d92dc5e1524","回家的路上 · On the Way Home"],["e2412474-a5b1-4ffa-ab2c-9afc19e581cb","下次再見 · Until We Meet Again"]]];
// Owner-approved lyric copy only; no source file links or private metadata.
const publishedLyrics = {'ce4f6639-34e8-4e72-803d-993bccc6335c': [["夜深了，燈還亮著，","Yè shēn le, dēng hái liàng zhe,","It's late at night, and the light is still on."],["窗外的雨，慢慢停了。","Chuāngwài de yǔ, mànmàn tíng le.","The rain outside slowly comes to a stop."],["翻開那年寫下的話，","Fānkāi nà nián xiě xià de huà,","I open the words I wrote that year,"],["才發現自己，還放不下。","Cái fāxiàn zìjǐ, hái fàng bu xià.","Only to discover I still can't let go."],["有些名字，不敢再提，","Yǒuxiē míngzi, bù gǎn zài tí,","Some names I no longer dare mention,"],["有些回憶，總躲不及。","Yǒuxiē huíyì, zǒng duǒ bu jí.","Some memories I can never quite escape."],["明明日子已走了很遠，","Míngmíng rìzi yǐ zǒu le hěn yuǎn,","Though the days have carried me so far,"],["心卻停在，那個冬天。","Xīn què tíng zài, nà ge dōngtiān.","My heart remains in that winter."],["我曾以為，記得越深，","Wǒ céng yǐwéi, jìde yuè shēn,","I used to think that the more deeply I remembered,"],["就能證明，我真的後悔。","Jiù néng zhèngmíng, wǒ zhēn de hòuhuǐ.","The more it would prove my regret was real."],["可一遍一遍責怪自己，","Kě yí biàn yí biàn zéguài zìjǐ,","But blaming myself over and over"],["也換不回，錯過的昨天。","Yě huàn bu huí, cuòguò de zuótiān.","Cannot bring back the yesterday I lost."],["放過自己，不是忘記，","Fàngguò zìjǐ, bú shì wàngjì,","Letting myself go doesn't mean forgetting"],["那些曾讓別人落下的淚滴。","Nàxiē céng ràng biérén luò xià de lèidī.","The tears I once caused others to shed."],["我會記得，也會珍惜，","Wǒ huì jìde, yě huì zhēnxī,","I will remember, and I will cherish what matters,"],["只是別再把心，鎖在過去。","Zhǐshì bié zài bǎ xīn, suǒ zài guòqù.","But no longer lock my heart in the past."],["放過自己，慢慢練習，","Fàngguò zìjǐ, mànmàn liànxí,","Learning, little by little, to let myself go,"],["帶著不完美，繼續走下去。","Dài zhe bù wánměi, jìxù zǒu xiàqù.","To keep walking with my imperfections."],["如果明天，還有一點光，","Rúguǒ míngtiān, hái yǒu yì diǎn guāng,","If tomorrow still holds a little light,"],["我想試著，對自己溫柔一些。","Wǒ xiǎng shì zhe, duì zìjǐ wēnróu yìxiē.","I want to try being a little gentler with myself."],["今天經過，熟悉的街，","Jīntiān jīngguò, shúxī de jiē,","Today I passed a familiar street,"],["那家小店，換了招牌。","Nà jiā xiǎodiàn, huàn le zhāopái.","That little shop has changed its sign."],["想起當時倔強的自己，","Xiǎngqǐ dāngshí juéjiàng de zìjǐ,","Remembering how stubborn I was back then,"],["忽然笑了，也紅了眼睛。","Hūrán xiào le, yě hóng le yǎnjīng.","I suddenly smiled, my eyes filling with tears."],["我曾欠下，一句抱歉，","Wǒ céng qiàn xià, yí jù bàoqiàn,","I once owed someone an apology,"],["也曾辜負，真心的陪伴。","Yě céng gūfù, zhēnxīn de péibàn.","And failed to value sincere companionship."],["有些人或許不再相見，","Yǒuxiē rén huòxǔ bú zài xiāngjiàn,","Some people I may never meet again,"],["我仍希望，他們過得平安。","Wǒ réng xīwàng, tāmen guò de píng'ān.","Still, I hope their lives are peaceful."],["不是每道傷，都能癒合，","Bú shì měi dào shāng, dōu néng yùhé,","Not every wound can heal,"],["不是每句話，都有回音。","Bú shì měi jù huà, dōu yǒu huíyīn.","Not every word receives an answer."],["能做的不是改寫從前，","Néng zuò de bú shì gǎixiě cóngqián,","What I can do is not rewrite the past,"],["而是往後，別再重演。","Ér shì wǎnghòu, bié zài chóngyǎn.","But make sure I don't repeat it."],["放過自己，不是忘記，","Fàngguò zìjǐ, bú shì wàngjì,","Letting myself go doesn't mean forgetting"],["那些曾讓別人落下的淚滴。","Nàxiē céng ràng biérén luò xià de lèidī.","The tears I once caused others to shed."],["我會記得，也會珍惜，","Wǒ huì jìde, yě huì zhēnxī,","I will remember, and I will cherish what matters,"],["只是別再把心，鎖在過去。","Zhǐshì bié zài bǎ xīn, suǒ zài guòqù.","But no longer lock my heart in the past."],["放過自己，慢慢練習，","Fàngguò zìjǐ, mànmàn liànxí,","Learning, little by little, to let myself go,"],["帶著不完美，繼續走下去。","Dài zhe bù wánměi, jìxù zǒu xiàqù.","To keep walking with my imperfections."],["如果明天，還有一點光，","Rúguǒ míngtiān, hái yǒu yì diǎn guāng,","If tomorrow still holds a little light,"],["我想試著，對自己溫柔一些。","Wǒ xiǎng shì zhe, duì zìjǐ wēnróu yìxiē.","I want to try being a little gentler with myself."],["若有一天，再遇見從前的我，","Ruò yǒu yì tiān, zài yùjiàn cóngqián de wǒ,","If one day I meet my former self again,"],["我不會說，你什麼都沒做錯。","Wǒ bú huì shuō, nǐ shénme dōu méi zuò cuò.","I won't tell her she did nothing wrong."],["我會陪她，坐到天亮，","Wǒ huì péi tā, zuò dào tiān liàng,","I will sit beside her until dawn,"],["聽她說完，那些沒說出口的慌張。","Tīng tā shuō wán, nàxiē méi shuō chūkǒu de huāngzhāng.","And listen to all the fears she never voiced."],["然後告訴她，","Ránhòu gàosu tā,","Then I will tell her,"],["有些錯，真的要記得，","Yǒuxiē cuò, zhēn de yào jìde,","Some mistakes truly must be remembered,"],["但不必用一生，","Dàn bú bì yòng yì shēng,","But you don't need to spend a lifetime"],["去證明自己有多難過。","Qù zhèngmíng zìjǐ yǒu duō nánguò.","Proving how deeply you hurt."],["放過自己，不是逃避，","Fàngguò zìjǐ, bú shì táobì,","Letting myself go is not running away,"],["是把該承擔的，放進生命裡。","Shì bǎ gāi chéngdān de, fàng jìn shēngmìng lǐ.","It's carrying what is mine to take responsibility for."],["不再追問，能否重新來過，","Bú zài zhuīwèn, néng fǒu chóngxīn láiguò,","I no longer ask whether I can start over,"],["只願今後，少一些傷人的時刻。","Zhǐ yuàn jīnhòu, shǎo yìxiē shāng rén de shíkè.","I only hope to hurt others less from now on."],["放過自己，慢慢練習，","Fàngguò zìjǐ, mànmàn liànxí,","Learning, little by little, to let myself go,"],["讓心有勇氣，再相信自己。","Ràng xīn yǒu yǒngqì, zài xiāngxìn zìjǐ.","Giving my heart the courage to trust myself again."],["就算明天，仍有風雨，","Jiùsuàn míngtiān, réng yǒu fēngyǔ,","Even if tomorrow brings more storms,"],["也能抬起頭，走向晨曦。","Yě néng tái qǐ tóu, zǒu xiàng chénxī.","I can lift my head and walk toward dawn."],["窗外的雨，終於停了，","Chuāngwài de yǔ, zhōngyú tíng le,","The rain outside has finally stopped,"],["我把那盞燈，輕輕關了。","Wǒ bǎ nà zhǎn dēng, qīngqīng guān le.","I gently switch off that light."],["原來放下，不是失去，","Yuánlái fàngxià, bú shì shīqù,","I see now that letting go is not losing,"],["是終於願意，好好活下去。","Shì zhōngyú yuànyì, hǎohǎo huó xiàqù.","It's finally choosing to live fully again."]]};
const albums = [...document.querySelectorAll('#music .ink-albums strong')];
if (albums.length !== tracklists.length) return;
albums.forEach((a, i) => album.add(new Option(a.textContent, i)));
const selectedTracks = () => tracklists[Number(album.value)];
function clearEmbed() {
  host.replaceChildren();
  status.hidden = true;
}
function showTrack() {
  clearEmbed();
  const [id] = selectedTracks()[Number(track.value)];
  link.href = 'https://suno.com/song/' + id;
  link.hidden = false;
  lines.replaceChildren();
  lyrics.open = false;
  lyrics.hidden = !publishedLyrics[id];
  for (const row of publishedLyrics[id] || []) {
    const entry = document.createElement('article');
    row.forEach((value, i) => {
      const line = document.createElement('p');
      line.lang = ['zh-Hant', 'zh-Latn', 'en'][i];
      line.textContent = value;
      entry.append(line);
    });
    lines.append(entry);
  }
}
function showAlbum() {
  track.replaceChildren();
  selectedTracks().forEach(song => track.add(new Option(song[1], track.options.length)));
  showTrack();
}
album.addEventListener('change', showAlbum);
track.addEventListener('change', showTrack);
play.addEventListener('click', () => {
  if (host.firstChild) { host.firstChild.focus(); return; }
  const [id, name] = selectedTracks()[Number(track.value)];
  const player = document.createElement('iframe');
  player.title = 'Suno player: ' + name;
  player.referrerPolicy = 'strict-origin-when-cross-origin';
  player.setAttribute('sandbox','allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox');
  player.src = 'https://suno.com/embed/' + id;
  status.textContent = 'Press Play in the Suno player. If it does not load, open the track on Suno.';
  status.hidden = false;
  host.replaceChildren(player);
});
document.addEventListener('lhs:view-change', () => { if (byId('lhsPublic').hidden) clearEmbed(); });
showAlbum();
shell.hidden = false;
})();
