'use strict';
// 每行的最后一列都能定位到一个官方英文示例；中文简称、表情和分组仅用于本机检索。
window.elevenTags = (() => {
  const sources = {
    help: 'https://elevenlabs.io/docs/help-center/product/core-capabilities/text-to-speech/how-do-audio-tags-work-with-eleven-v3-and-v4',
    feeling: 'https://elevenlabs.io/docs/help-center/product/core-capabilities/text-to-speech/how-to-produce-emotions',
    list: 'https://elevenlabs.io/blog/elevenlabs-audio-tags-list',
    guide: 'https://elevenlabs.io/docs/overview/capabilities/text-to-speech/best-practices',
    tempo: 'https://elevenlabs.io/blog/eleven-v3-audio-tags-precision-delivery-control-for-ai-speech',
    intro: 'https://elevenlabs.io/blog/v3-audiotags',
    voice: 'https://elevenlabs.io/docs/overview/capabilities/text-to-speech/eleven-v4'
  };
  const entries = [
    ['心境','🙂','喜悦','happy','feeling'], ['心境','🙁','伤心','sad','feeling'],
    ['心境','😡','愤怒','angry','feeling'], ['心境','😟','担忧','worried','intro'],
    ['心境','😓','焦虑','anxious','list'], ['心境','😨','害怕','scared','list'],
    ['心境','😞','绝望','despair','list'], ['心境','🥹','脆弱','vulnerable','list'],
    ['心境','😮','受惊','startled','list'], ['心境','😯','惊叹','amazed','list'],
    ['心境','😔','疲倦','tired','intro'], ['心境','😌','安宁','peaceful','list'],
    ['心境','🫤','失落','let down','list'], ['心境','🤩','兴奋','excited','guide'],
    ['心境','😊','心满意足','content','list'], ['心境','😖','心烦','upset','intro'],
    ['态度','🧐','好奇','curious','help'], ['态度','😏','挖苦','sarcastic','guide'],
    ['态度','😈','使坏','mischievously','help'], ['态度','🤝','信任','trusting','list'],
    ['态度','🤔','沉思','thoughtful','list'], ['态度','🫥','疏离','distant','list'],
    ['态度','😒','不屑','dismissive','guide'], ['态度','🥺','同情','sympathetic','guide'],
    ['态度','🫶','安抚','reassuring','guide'], ['态度','❔','追问','questioning','tempo'],
    ['态度','😑','不耐烦','annoyed','voice'], ['态度','😎','自豪','proud','list'],
    ['态度','🥳','俏皮','playful','list'], ['态度','🫤','迟疑','hesitant','tempo'],
    ['态度','😬','紧张','nervous','tempo'], ['态度','👐','随意','casual','voice'],
    ['发声','🤫','耳语','whispers','help'], ['发声','📣','喊叫','shouts','help'],
    ['发声','🪶','轻声','softly','intro'], ['发声','📢','洪亮','booming','intro'],
    ['发声','🤐','低声嘀咕','under his breath','voice'], ['发声','➖','平淡','flatly','tempo'],
    ['发声','✦','加重语气','emphasized','tempo'], ['发声','🎵','唱出','sings','guide'],
    ['发声','🧊','克制','understated','tempo'], ['发声','🎭','戏剧化','dramatically','guide'],
    ['节奏','⏸','停顿','pause','tempo'], ['节奏','⏳','长停顿','long pause','list'],
    ['节奏','⏩','急促','rushed','tempo'], ['节奏','🐢','渐慢','slows down','tempo'],
    ['节奏','〰','拖长','drawn out','intro'], ['节奏','💬','结巴','stammers','tempo'],
    ['节奏','↩','重复','repeats','tempo'], ['节奏','⚡','连珠炮','rapid-fire','tempo'],
    ['节奏','✋','插话','interrupting','intro'], ['节奏','🎚','从容清楚','deliberate','tempo'],
    ['反应','😮‍💨','叹气','sighs','help'], ['反应','😢','哭泣','crying','help'],
    ['反应','😄','笑出声','laughs','help'], ['反应','🤭','咯咯笑','giggles','guide'],
    ['反应','🤣','笑得更厉害','laughs harder','guide'], ['反应','🌬','呼气','exhales','guide'],
    ['反应','😤','哼鼻','snorts','guide'], ['反应','🥤','吞咽','swallows','guide'],
    ['反应','😶','使劲咽口水','gulps','tempo'], ['反应','🗣','清嗓','clears throat','help'],
    ['反应','😲','倒吸气','gasps','intro'], ['反应','😷','咳嗽','coughing','intro']
  ];
  return entries.map(([group,icon,name,cue,source])=>({group,icon,name,cue,source:sources[source]}));
})();
