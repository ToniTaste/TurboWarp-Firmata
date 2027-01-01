"use strict";
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const source=fs.readFileSync(path.join(__dirname,"..","firmata.js"),"utf8");
const f=(...a)=>[240,...a,247], df=(...a)=>f(13,...a);
const wait=ms=>new Promise(r=>setTimeout(r,ms));
function firmware(name){return f(121,0,7,...Array.from(name,c=>[c.charCodeAt(0),0]).flat());}
function sample(board, a=0, b=0, gesture=5){
  const payload=Array(board==="microbit"?30:47).fill(0);
  payload[0]=a;payload[1]=b;payload[5]=gesture;
  payload[6]=100;payload[11]=22;payload[14]=0;payload[15]=0;
  payload[19]=1;payload[20]=0;payload[21]=8;
  if(board==="calliopemini3"){payload[44]=1;payload[45]=44;payload[46]=2;}
  return df(10,...payload);
}
function create(board){
  const writes=[],hats=[],refreshes=[];let extension,controller,closed=false,enabled=false,lightEnabled=false,reportRequests=0;
  const port={
    async open(options){assert.equal(options.baudRate,57600);
      this.readable=new ReadableStream({start(c){controller=c;}});
      this.writable=new WritableStream({write(bytes){
        const arr=Array.from(bytes);writes.push(arr);
        if(arr.join()==="249")controller.enqueue(Uint8Array.from([249,2,6]));
        if(arr.join()==="240,121,247"){
          const reply=firmware(board);controller.enqueue(Uint8Array.from(reply.slice(0,5)));controller.enqueue(Uint8Array.from(reply.slice(5)));
        }
        if(arr.join()==="240,107,247"){
          const caps=Array.from({length:4},(_,i)=>[0,1,1,1,...(board==="calliope"&&(i===0||i===3)?[]:[2,10]),3,10,127]).flat();
          controller.enqueue(Uint8Array.from(f(108,...caps)));
        }
        if(arr.join()==="240,105,247")controller.enqueue(Uint8Array.from(f(106,...(board==="calliope"?[127,1,2,127]:[0,1,2,3]))));
        if(arr.join()==="255"){
          enabled=board==="calliope";lightEnabled=false;
          if(board!=="calliope")controller.enqueue(Uint8Array.from(df(42)));
        }
        if(arr.join()==="240,13,42,247"){
          reportRequests++;
          // Simulate mini 3 requesting the enable a second time after the
          // initial attempt, matching captured request frames.
          if(board!=="calliopemini3"||reportRequests>=2)enabled=true;
          if(enabled&&lightEnabled)controller.enqueue(Uint8Array.from(sample(board)));
        }
        if(arr.join()==="240,13,32,2,1,247"){
          lightEnabled=true;
          if(enabled)controller.enqueue(Uint8Array.from(sample(board)));
          else setTimeout(()=>{if(!closed)controller.enqueue(Uint8Array.from(df(42)));},100);
        }
        if(arr.join()==="193,1")controller.enqueue(Uint8Array.from([225,0,4]));
        if(arr.join()==="208,1")controller.enqueue(Uint8Array.from([144,2,0]));
        if(board!=="calliopemini3"&&arr.slice(0,4).join()==="240,13,9,1")controller.enqueue(Uint8Array.from(df(9,1)));
      }});
    },
    async close(){closed=true;}
  };
  const serial={requestPort:async()=>port,addEventListener(){},removeEventListener(){}};
  const runtime=new EventEmitter();
  runtime.startHats=(opcode,fields)=>hats.push([opcode,{...fields}]);
  const Scratch={extensions:{unsandboxed:true,register:x=>{extension=x;}},vm:{runtime,extensionManager:{refreshBlocks:id=>refreshes.push(id)}},
    BlockType:Object.fromEntries(["BUTTON","EVENT","REPORTER","BOOLEAN","COMMAND"].map(x=>[x,x])),
    ArgumentType:{STRING:"string",NUMBER:"number",COLOR:"color"}};
  vm.runInNewContext(source,{Scratch,navigator:{serial},console,setTimeout,clearTimeout,Uint8Array,TextEncoder,TextDecoder});
  return {e:extension,writes,hats,refreshes,closed:()=>closed,feed:bytes=>controller.enqueue(Uint8Array.from(bytes))};
}
async function run(board){
  const {e,writes,hats,feed,closed,refreshes}=create(board);
  let info=e.getInfo();
  assert.equal(info.id,"tonifirmata");
  assert(info.blocks.some(b=>b.func==="connect"));
  assert.equal(e.isConnected(),false);assert.equal(e.temperature(),"");
  await e.connect();await wait(300);
  assert(e.isConnected(),e.connectionStatus());
  assert.equal(e.version,"0.7");assert.equal(e.protocol,"2.6");
  assert(writes.some(a=>a.join()==="240,107,247"));
  assert(writes.some(a=>a.join()==="240,105,247"));
  // No manual sensor injection: the simulated firmware releases its first
  // packet only upon the correct startup exchange.
  assert(e.hasData(),board+": sensor handshake failed");
  if(board==="calliopemini3")assert(writes.filter(a=>a.join()===df(42).join()).length>=2);
  if(board==="microbit")assert(writes.some(a=>a.join()===df(42).join()));
  assert(e.hasData());assert.equal(e.temperature(),22);assert.equal(e.brightness(),100);
  assert.equal(e.rotation({ANGLE:"roll"}),0);assert.equal(e.rotation({ANGLE:"pitch"}),0);
  assert.equal(e.acceleration({AXIS:"z"}),-1024);
  assert.equal(e.tiltAngle({DIRECTION:"left"}),0);
  assert.equal(e.isTilted({DIRECTION:"any"}),false);
  if(board==="calliopemini3"){
    assert.equal(e.soundLevel(),300);assert.equal(e.touchPressed({PIN:"Logo"}),true);
    assert(e.getInfo().menus.touch.items.includes("Logo"));
  }
  const left=sample(board); // payload starts after F0, 0D, 0A
  left[3+13]=1;left[3+14]=0;left[3+15]=4; // x=-512 mg
  feed(left);await wait(20);
  assert.equal(e.tiltAngle({DIRECTION:"left"}),27);
  assert.equal(e.tiltAngle({DIRECTION:"right"}),-27);
  assert.equal(e.isTilted({DIRECTION:"left"}),true);
  assert.equal(e.isTilted({DIRECTION:"right"}),false);
  assert.equal(e.isTilted({DIRECTION:"any"}),true);
  feed(left);await wait(20);
  assert.equal(hats.filter(h=>h[0]==="tonifirmata_whenTilted"&&h[1].DIRECTION==="left").length,1);
  feed(sample(board));await wait(20);
  assert.equal(e.isTilted({DIRECTION:"any"}),false);
  feed(left);await wait(20);
  assert.equal(hats.filter(h=>h[0]==="tonifirmata_whenTilted"&&h[1].DIRECTION==="left").length,2);
  feed(sample(board,1));await wait(20);
  feed(sample(board,1));await wait(20);
  assert.equal(hats.filter(h=>h[0]==="tonifirmata_whenButton"&&h[1].BUTTON==="A").length,1);
  assert.equal(e.buttonPressed({BUTTON:"A"}),true);
  feed(sample(board,0,0,11));await wait(20);
  assert(hats.some(h=>h[0]==="tonifirmata_whenGesture"&&h[1].GESTURE==="11"));
  await e.setPixel({X:2,Y:2,STATE:"1"});assert.deepEqual(writes.at(-1),df(5,0,2,2,1));
  await e.showPattern({PATTERN:"1000000000000000000000001"});assert.deepEqual(writes.at(-1),df(5,3,16,0,0,0,1));
  await e.clearMatrix();assert.deepEqual(writes.at(-1),df(5,2));
  if(board==="calliope"){
    await e.setColor({LED:"all",COLOR:"#ff0000"});assert.deepEqual(writes.at(-1),df(50,1,127,1,0,0,0,0,0,0));
  }
  if(board==="calliopemini3"){
    await e.setColor({LED:"1",COLOR:"#0000ff"});assert.deepEqual(writes.at(-1),df(51,1,127,1,0,0,0,0,0,0,0,0,0,0));
    await e.setColor({LED:"2",COLOR:"#00ff00"});assert.deepEqual(writes.at(-1),df(51,1,127,1,0,0,0,126,3,0,0,0,0,0));
  }
  assert(refreshes.includes("tonifirmata"));
  assert.equal(Boolean(e.getInfo().blocks.find(b=>b.opcode==="setColor").hideFromPalette),board==="microbit");
  assert.equal(e.getInfo().menus.analogPins.items.includes("P0"),board!=="calliope");
  assert.equal(await e.readAnalog({PIN:"P1"}),512);
  assert(writes.some(a=>a.join()==="244,1,2"));
  assert.equal(await e.readDigital({PIN:"P1"}),true);
  assert(writes.some(a=>a.join()==="193,0"));
  await Promise.all([e.writeDigital({PIN:"P1",STATE:"1"}),e.writeDigital({PIN:"P2",STATE:"1"})]);
  assert.deepEqual(writes.at(-1),[144,6,0]);
  await e.writeDigital({PIN:"P1",STATE:"0"});assert.deepEqual(writes.at(-1),[144,4,0]);
  await e.writeAnalog({PIN:"P1",VALUE:512});assert.deepEqual(writes.at(-1),[225,0,4]);
  const count=writes.length;
  if(board==="calliope"){assert.equal(await e.readAnalog({PIN:"P0"}),"");assert.equal(writes.length,count);}
  await e.radioEnable({STATE:"1"});assert.deepEqual(writes.at(-1),df(16,0,1));
  await e.radioChannel({CHANNEL:7});assert.deepEqual(writes.at(-1),df(16,1,7));
  await e.radioSend({MESSAGE:"ä"});assert.deepEqual(writes.at(-1),df(16,2,67,1,36,1));
  feed(df(16,67,1,36,1));await wait(5);
  assert.equal(e.radioMessage(),"ä");assert(hats.some(h=>h[0]==="tonifirmata_whenRadio"));
  await e.setTempo({BPM:120});assert.deepEqual(writes.at(-1),df(9,3,120,0));
  await e.playTone({PIN:"P1",HZ:440,MS:20});
  assert(writes.some(a=>a.join()===df(9,1,1,56,3,16).join()));assert.deepEqual(writes.at(-1),df(9,3,120,0));
  await e.playNote({PIN:"P2",NOTE:440,BEAT:"0.0625"});assert.deepEqual(writes.at(-1),df(9,1,2,56,3,16));
  const selectedPin=board==="calliope"?4:board==="calliopemini3"?100:0;
  assert.equal(e.getInfo().menus.tonePins.items[0].value,"auto");
  await e.playTone({PIN:"auto",HZ:440,MS:20});
  assert(writes.some(a=>a.join()===df(9,1,selectedPin,56,3,16).join()));
  await e.playNote({PIN:"auto",NOTE:440,BEAT:"0.0625"});
  assert.deepEqual(writes.at(-1),df(9,1,selectedPin,56,3,16));
  if(board==="microbit"){
    assert(e.getInfo().menus.tonePins.items.some(item=>item.value==="speakerV2"));
    await e.playNote({PIN:"speakerV2",NOTE:440,BEAT:"0.0625"});
    assert.deepEqual(writes.at(-1),df(9,1,100,56,3,16));
  }
  await e.disconnect();assert(closed());assert.equal(e.isConnected(),false);
  assert.equal(e.acceleration({AXIS:"x"}),"");assert.equal(e.buttonPressed({BUTTON:"A"}),false);
  assert.equal(e.isTilted({DIRECTION:"any"}),false);assert.equal(e.tiltAngle({DIRECTION:"left"}),"");
  console.log("PASS",board,"handshake, sensors, event edges, LEDs, pin modes, radio, tones, palette, disconnect");
}
(async()=>{for(const board of ["microbit","calliope","calliopemini3"])await run(board);})().catch(err=>{console.error(err);process.exitCode=1;});
