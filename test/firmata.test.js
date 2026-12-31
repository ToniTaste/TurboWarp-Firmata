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
  return df(10,...payload);
}
function create(board){
  const writes=[],hats=[];let extension,controller,closed=false;
  const port={
    async open(options){assert.equal(options.baudRate,57600);
      this.readable=new ReadableStream({start(c){controller=c;}});
      this.writable=new WritableStream({write(bytes){
        const arr=Array.from(bytes);writes.push(arr);
        if(arr.join()==="249")controller.enqueue(Uint8Array.from([249,2,6]));
        if(arr.join()==="240,121,247"){
          const reply=firmware(board);controller.enqueue(Uint8Array.from(reply.slice(0,5)));controller.enqueue(Uint8Array.from(reply.slice(5)));
        }
        if(arr.join()==="240,107,247")controller.enqueue(Uint8Array.from(f(108,127)));
        if(arr.join()==="240,105,247")controller.enqueue(Uint8Array.from(f(106,127)));
      }});
    },
    async close(){closed=true;}
  };
  const serial={requestPort:async()=>port,addEventListener(){},removeEventListener(){}};
  const runtime=new EventEmitter();
  runtime.startHats=(opcode,fields)=>hats.push([opcode,{...fields}]);
  const Scratch={extensions:{unsandboxed:true,register:x=>{extension=x;}},vm:{runtime},
    BlockType:Object.fromEntries(["BUTTON","EVENT","REPORTER","BOOLEAN","COMMAND"].map(x=>[x,x])),
    ArgumentType:{STRING:"string",NUMBER:"number",COLOR:"color"}};
  vm.runInNewContext(source,{Scratch,navigator:{serial},console,setTimeout,clearTimeout,Uint8Array});
  return {e:extension,writes,hats,closed:()=>closed,feed:bytes=>controller.enqueue(Uint8Array.from(bytes))};
}
async function run(board){
  const {e,writes,hats,feed,closed}=create(board);
  let info=e.getInfo();
  assert.equal(info.id,"tonifirmata");
  assert(info.blocks.some(b=>b.func==="connect"));
  assert.equal(e.isConnected(),false);assert.equal(e.temperature(),"");
  await e.connect();await wait(300);
  assert(e.isConnected(),e.connectionStatus());
  assert.equal(e.version,"0.7");assert.equal(e.protocol,"2.6");
  assert(writes.some(a=>a.join()==="240,107,247"));
  assert(writes.some(a=>a.join()==="240,105,247"));
  feed(sample(board));await wait(20);
  assert(e.hasData());assert.equal(e.temperature(),22);assert.equal(e.brightness(),100);
  assert.equal(e.rotation({ANGLE:"roll"}),0);assert.equal(e.rotation({ANGLE:"pitch"}),0);
  assert.equal(e.acceleration({AXIS:"z"}),-1024);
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
  await e.disconnect();assert(closed());assert.equal(e.isConnected(),false);
  assert.equal(e.acceleration({AXIS:"x"}),"");assert.equal(e.buttonPressed({BUTTON:"A"}),false);
  console.log("PASS",board,"handshake, split packets, sensors, event edges, LEDs, disconnect");
}
(async()=>{for(const board of ["microbit","calliope","calliopemini3"])await run(board);})().catch(err=>{console.error(err);process.exitCode=1;});
