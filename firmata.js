// Name: Mikrocontroller / Firmata
// ID: tonifirmata
// Description: Connect micro:bit and Calliope mini to TurboWarp via USB.
// Version: 0.2.2
// Standalone, independently implemented client for the observed Firmata protocol.
(function (Scratch) {
  "use strict";
  if (!Scratch.extensions.unsandboxed) {
    throw new Error("Die Erweiterung Mikrocontroller benötigt den Modus ohne Sandbox.");
  }
  const ID = "tonifirmata";
  const {BlockType: BT, ArgumentType: AT} = Scratch;
  const runtime = Scratch.vm.runtime;
  const devices = {microbit: "micro:bit", calliope: "Calliope mini 1/2", calliopemini3: "Calliope mini 3"};
  const gestures = [{text:"Logo oben", value:"1"}, {text:"Logo unten", value:"2"},
    {text:"nach links neigen", value:"3"}, {text:"nach rechts neigen", value:"4"},
    {text:"Display oben", value:"5"}, {text:"Display unten", value:"6"},
    {text:"freier Fall", value:"7"}, {text:"3g", value:"8"}, {text:"6g", value:"9"},
    {text:"8g", value:"10"}, {text:"schütteln", value:"11"}];
  const tiltDirections = [{text:"links",value:"left"},{text:"rechts",value:"right"},{text:"vorn",value:"front"},{text:"hinten",value:"back"}];
  const tiltThreshold = 15;
  const frame = (...d) => [0xf0, ...d, 0xf7];
  const command = (...d) => frame(0x0d, ...d);
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const uint14 = (a, i) => i + 1 < a.length ? (a[i] & 127) + (a[i + 1] & 127) * 128 : null;
  const signed14 = (a, i) => i + 2 < a.length ? (a[i] ? -1 : 1) * uint14(a, i + 1) : null;
  const split7 = v => [v & 127, (v >>> 7) & 127];
  const clamp = (v, min, max) => Math.round(Math.min(max, Math.max(min, Number(v) || 0)));
  const text = v => String(v ?? "");
  const beatValues = [[1/16,16],[1/8,8],[1/4,4],[1/2,2],[1,1],[2,32],[4,64]];
  const notes = ["C","Cis","D","Dis","E","F","Fis","G","Gis","A","Ais","H"];
  const noteMenu = Array.from({length:36},(_,i)=>({text:notes[i%12]+(3+Math.floor(i/12)),value:String(Math.round(440*2**((48+i-69)/12)))}));
  function angles(x, y, z) {
    if (Math.hypot(x, y, z) < 50) return {pitch:null,roll:null};
    const h = Math.hypot(x,z);
    let pitch = Math.atan2(y,h) * 180/Math.PI;
    if (z > 0) pitch = (y < 0 ? -180 : 180) - pitch;
    return {pitch:Math.round(pitch),roll:h < 1 ? null : Math.round(Math.atan2(x,-z)*180/Math.PI)};
  }
  // Directional inclination, distinct from full-range roll/pitch. The
  // accelerometer estimates gravity only when motion is sufficiently slow.
  function directionalTilt(values, direction) {
    if (!values) return null;
    const {x,y,z} = values;
    const strength = Math.hypot(x,y,z);
    if (strength < 50) return null;
    const component = {left:-x,right:x,front:-y,back:y}[direction];
    return Number.isFinite(component) ? (Math.round(Math.asin(component/strength)*180/Math.PI)||0) : null;
  }
  function tilted(values, direction) {
    if (direction === "any") return tiltDirections.some(d=>tilted(values,d.value));
    const angle = directionalTilt(values,direction);
    return angle !== null && angle >= tiltThreshold;
  }
  function decodeSensors(a, board) {
    if (a.length < 22) return null;
    const values = {
      A: Boolean(a[0]), B: Boolean(a[1]), P0:Boolean(a[2]), P1:Boolean(a[3]), P2:Boolean(a[4]),
      gesture:a[5], light:uint14(a,6), heading:uint14(a,8), temperature:signed14(a,10),
      x:signed14(a,13), y:signed14(a,16), z:signed14(a,19)
    };
    values.AB = values.A && values.B;
    Object.assign(values, angles(values.x, values.y, values.z));
    values.strength = Math.round(Math.hypot(values.x, values.y, values.z));
    if (board === "microbit") {
      values.logo = a.length > 27 ? Boolean(a[27]) : null;
      values.sound = uint14(a,28);
    } else {
      values.P3 = a.length > 27 ? Boolean(a[27]) : null;
      values.mx = signed14(a,28); values.my = signed14(a,31); values.mz = signed14(a,34);
      values.sound = board === "calliopemini3" ? uint14(a,45) : (a[37] ?? null);
      if (board === "calliopemini3") values.logo = a.length > 44 ? a[44] === 1 : null;
      if ([values.mx,values.my,values.mz].every(Number.isFinite)) {
        values.mstrength = Math.round(Math.hypot(values.mx,values.my,values.mz));
      }
    }
    return values;
  }
  function firmwareInfo(a) {
    if (a.length < 3) return null;
    let name = "";
    for (let i=3;i+1<a.length;i+=2) name += String.fromCharCode(uint14(a,i)&255);
    return {name:name.replace(/\0/g,"").trim().toLowerCase(), version:a[1]+"."+a[2]};
  }
  class Parser {
    constructor(callback) { this.callback=callback; this.sysex=null; this.pending=[]; this.remaining=0; }
    feed(input) {
      for (const byte of input) {
        if (byte===0xf0) { this.sysex=[]; this.pending=[]; this.remaining=0; continue; }
        if (this.sysex!==null) {
          if (byte===0xf7) { const data=this.sysex; this.sysex=null; this.callback("sysex",data); continue; }
          if (byte<128) { this.sysex.push(byte); if (this.sysex.length>8192) this.sysex=null; continue; }
          this.sysex=null;
        }
        if (byte>=128) {
          this.pending=[byte];
          this.remaining=(byte===0xf9 || (byte&240)===224 || (byte&240)===144)?2:0;
        } else if (this.remaining) {
          this.pending.push(byte);
          if (--this.remaining===0) this.callback("message",this.pending);
        }
      }
    }
  }
  class FirmataExtension {
    constructor() {
      this.session=null; this.board=""; this.version=""; this.protocol="";
      this.state="Nicht verbunden"; this.values=null; this.lastSample=0;
      this.pixels=Array(25).fill(false); this.colors=[0,0,0];
      this.onDisconnect = event => {
        if (this.session && (event.target===this.session.port || event.port===this.session.port)) {
          void this._close(this.session,"USB-Verbindung getrennt");
        }
      };
      if (navigator.serial) navigator.serial.addEventListener("disconnect",this.onDisconnect);
      this.onProjectLoaded=()=>{if(this.session)void this.disconnect();};
      runtime.on("PROJECT_LOADED",this.onProjectLoaded);
    }
    getInfo() {
      const arg=(menu,defaultValue)=>({type:AT.STRING,menu,defaultValue});
      const num=defaultValue=>({type:AT.NUMBER,defaultValue});
      const str=defaultValue=>({type:AT.STRING,defaultValue});
      const menu=(items,acceptReporters=true)=>({items,acceptReporters});
      const event=(opcode,label,args)=>({opcode,blockType:BT.EVENT,text:label,arguments:args,isEdgeActivated:false});
      const reporter=(opcode,label,args)=>({opcode,blockType:BT.REPORTER,text:label,arguments:args});
      const boolean=(opcode,label,args)=>({opcode,blockType:BT.BOOLEAN,text:label,arguments:args});
      const output=(opcode,label,args)=>({opcode,blockType:BT.COMMAND,text:label,arguments:args});
      const info = {
        id:ID,name:"Mikrocontroller",color1:"#397e85",color2:"#306c72",color3:"#25575c",
        blocks:[
          {blockType:BT.BUTTON,text:"USB verbinden",func:"connect"},
          {blockType:BT.BUTTON,text:"USB trennen",func:"disconnect"},
          boolean("isConnected","Mikrocontroller verbunden?"),
          boolean("hasData","Sensorwerte verfügbar?"),
          reporter("deviceName","Mikrocontroller"),
          reporter("connectionStatus","Verbindungsstatus"),
          "---",
          event("whenButton","Wenn Taste [BUTTON] gedrückt",{BUTTON:arg("eventButtons","A")}),
          event("whenGesture","Wenn Geste [GESTURE] erkannt",{GESTURE:arg("eventGestures","11")}),
          event("whenTilted","Wenn nach [DIRECTION] geneigt",{DIRECTION:arg("eventTiltDirections","left")}),
          event("whenTouch","Wenn [PIN] berührt",{PIN:arg("eventTouch","P0")}),
          boolean("buttonPressed","Taste [BUTTON] gedrückt?",{BUTTON:arg("buttons","A")}),
          boolean("gestureDetected","Geste [GESTURE] erkannt?",{GESTURE:arg("gestures","11")}),
          boolean("touchPressed","[PIN] berührt?",{PIN:arg("touch","P0")}),
          boolean("isTilted","Nach [DIRECTION] geneigt?",{DIRECTION:arg("tiltAny","left")}),
          reporter("tiltAngle","Neigungswinkel nach [DIRECTION] (°)",{DIRECTION:arg("tiltDirections","left")}),
          reporter("acceleration","Beschleunigung [AXIS] (mg)",{AXIS:arg("axes","x")}),
          reporter("rotation","Neigung [ANGLE] (°)",{ANGLE:arg("angles","roll")}),
          reporter("brightness","Helligkeit"),
          reporter("temperature","Temperatur (°C)"),
          reporter("soundLevel","Lautstärke"),
          reporter("heading","Kompassausrichtung (°)"),
          reporter("magneticForce","Magnetfeld [AXIS]",{AXIS:arg("axes","strength")}),
          "---",
          {blockType:BT.BUTTON,text:"LED-Muster entwerfen",func:"editPattern"},
          output("showPattern","Zeige LED-Muster [PATTERN]",{PATTERN:str("0101001010000001000101110")}),
          output("setPixel","LED x [X] y [Y] [STATE]",{X:num(2),Y:num(2),STATE:arg("onoff","1")}),
          output("clearMatrix","Lösche LED-Matrix"),
          output("setBrightness","Setze Matrixhelligkeit auf [VALUE]",{VALUE:num(255)}),
          output("showText","Zeige Text [TEXT]",{TEXT:str("Hallo")}),
          output("stopText","Stoppe Textanzeige"),
          "---",
          output("setColor","Setze Farb-LED [LED] auf [COLOR]",{LED:arg("leds","all"),COLOR:{type:AT.COLOR,defaultValue:"#ff0000"}}),
          output("clearColor","Schalte Farb-LEDs aus"),
          "---",
          reporter("readAnalog","Analogwert an [PIN]",{PIN:arg("analogPins","P1")}),
          boolean("readDigital","Digitalwert an [PIN] HIGH?",{PIN:arg("inputPins","P1")}),
          output("writeDigital","Setze [PIN] digital auf [STATE]",{PIN:arg("outputPins","P1"),STATE:arg("levels","1")}),
          output("writeAnalog","Setze [PIN] analog auf [VALUE]",{PIN:arg("pwmPins","P1"),VALUE:num(512)}),
          "---",
          output("playTone","Spiele Ton [HZ] Hz für [MS] ms über [PIN]",{PIN:arg("tonePins","auto"),HZ:num(440),MS:num(500)}),
          output("playNote","Spiele Note [NOTE] für [BEAT] Schläge über [PIN]",{PIN:arg("tonePins","auto"),NOTE:arg("notes","440"),BEAT:arg("beats","1")}),
          output("setTempo","Setze Tempo auf [BPM] Schläge/min",{BPM:num(120)}),
          "---",
          output("radioEnable","Schalte Funk [STATE]",{STATE:arg("onoff","1")}),
          output("radioChannel","Setze Funkkanal auf [CHANNEL]",{CHANNEL:num(7)}),
          output("radioSend","Sende per Funk [MESSAGE]",{MESSAGE:str("Hallo")}),
          event("whenRadio","Wenn Funknachricht empfangen"),
          reporter("radioMessage","Letzte Funknachricht")
        ],
        menus:{
          eventButtons:menu(["A","B","A+B"],false),buttons:menu(["A","B","A+B"]),
          eventGestures:menu(gestures,false),gestures:menu(gestures),
          eventTouch:menu(this._touchMenu(),false),touch:menu(this._touchMenu()),
          tiltDirections:menu(tiltDirections),tiltAny:menu([...tiltDirections,{text:"beliebig",value:"any"}]),
          eventTiltDirections:menu([...tiltDirections,{text:"beliebig",value:"any"}],false),
          axes:menu(["x","y","z",{text:"gesamt",value:"strength"}]),
          angles:menu([{text:"Roll",value:"roll"},{text:"Pitch",value:"pitch"}]),
          onoff:menu([{text:"ein",value:"1"},{text:"aus",value:"0"}]),
          leds:menu(this.board==="calliope"?[{text:"alle",value:"all"}]:[{text:"alle",value:"all"},{text:"1",value:"1"},{text:"2",value:"2"},{text:"3",value:"3"}]),
          analogPins:menu(this._pinMenu(2)),inputPins:menu(this._pinMenu(0)),outputPins:menu(this._pinMenu(1)),pwmPins:menu(this._pinMenu(3)),
          tonePins:menu(this._toneMenu()),
          levels:menu([{text:"HIGH (1)",value:"1"},{text:"LOW (0)",value:"0"}]),
          notes:menu(noteMenu),beats:menu(beatValues.map(([n])=>String(n)))
        }
      };
      if(this.board==="microbit")for(const b of info.blocks){
        if(["setColor","clearColor","magneticForce"].includes(b.opcode))b.hideFromPalette=true;
      }
      return info;
    }
    _touchMenu(){return this.board==="microbit"?["P0","P1","P2","Logo"]:this.board==="calliope"?["P0","P1","P2","P3"]:["P0","P1","P2","P3","Logo"];}
    _refresh(){try{const manager=Scratch.vm.extensionManager;const result=manager?.refreshBlocks?.(ID);result?.catch?.(()=>{});}catch{}}
    _pinMenu(mode){
      const pins=this.board==="microbit"?[0,1,2]:this.board==="calliope"?[0,1,2,3]:[0,1,2,3];
      const s=this.session;
      const supported=s?.capabilities?.length?pins.filter(p=>s.capabilities[p]?.[mode]!==undefined&&(mode!==2||s.mapping[p]<16)):pins;
      return supported.length?supported.map(p=>"P"+p):[{text:"nicht verfügbar",value:"none"}];
    }
    _toneMenu(){
      const pins=this._pinMenu(3);
      if(this.board==="microbit")return [{text:"P0 (Standard)",value:"auto"},{text:"Lautsprecher (nur V2)",value:"speakerV2"},...pins];
      return [{text:this.board?"Lautsprecher":"Lautsprecher / P0",value:"auto"},...pins];
    }
    _soundPin(s,label){
      if(label==="auto"){
        // These are firmware command selectors, NOT exposed GPIO numbers.
        if(this.board==="calliope")return 4;
        if(this.board==="calliopemini3")return 100;
        return this._pin(s,"P0",3);
      }
      if(label==="speakerV2")return this.board==="microbit"?100:-1;
      return this._pin(s,label,3);
    }
    _active(s) { return this.session===s && !s.closing; }
    async connect() {
      if (this.session || this.connecting) return;
      if (!navigator.serial) { this.state="Web Serial nicht verfügbar – Chrome/Edge verwenden"; return; }
      this.connecting=true; this.state="USB-Port auswählen";
      let port, session;
      try {
        // This call is made directly from the palette button's user gesture.
        port=await navigator.serial.requestPort();
        await port.open({baudRate:57600,dataBits:8,stopBits:1,parity:"none",flowControl:"none"});
        session={port,reader:null,writer:null,closing:false,ready:false,stage:"query",queue:Promise.resolve(),capabilities:[],mapping:[],pinModes:{},digitalIn:{},digitalOut:{},analogIn:{},pinQueue:Promise.resolve(),soundQueue:Promise.resolve(),tempo:120,radioMessage:""};
        this.session=session; this.values=null; this.lastSample=0; this.board=""; this.version=""; this.protocol="";
        session.reader=port.readable.getReader(); session.writer=port.writable.getWriter();
        session.parser=new Parser((type,data)=>this._receive(session,type,data));
        this.state="USB offen – Firmware wird erkannt";
        session.readTask=this._read(session);
        await pause(450);
        if (!this._active(session)) return;
        await this._send(session,[0xf9]); await this._send(session,frame(0x79));
        session.timeout=setTimeout(()=>void this._retry(session),3500);
      } catch(e) {
        if(session) await this._close(session,"Verbindungsfehler: "+e.message);
        else { if(port)try{await port.close();}catch{} this.state=e.name==="NotFoundError"?"Keine Verbindung ausgewählt":"Verbindungsfehler: "+e.message; }
      } finally { this.connecting=false; }
    }
    async _retry(s) {
      if(!this._active(s)||s.ready) return;
      if(this.board && s.stage!=="initializing") { await this._initialize(s); return; }
      if(!this.board) {
        await this._send(s,[0xf9]); await this._send(s,frame(0x79));
        s.timeout=setTimeout(()=>{if(this._active(s)&&!s.ready&&!this.board)this.state="Keine passende Firmata-Firmware erkannt";},3500);
      }
    }
    async _read(s) {
      try {
        while(this._active(s)) {
          const {value,done}=await s.reader.read(); if(done)break;
          if(value)s.parser.feed(value);
        }
      } catch(e) { if(this._active(s)) this.state="Lesefehler: "+e.message; }
      finally { if(this._active(s)) setTimeout(()=>void this._close(s,"USB-Verbindung beendet"),0); }
    }
    _send(s,bytes) {
      if(!this._active(s)||!s.writer)return Promise.resolve(false);
      const pending=s.queue.then(async()=>{
        if(!this._active(s))return false;
        await s.writer.write(Uint8Array.from(bytes));return true;
      });
      s.queue=pending.catch(e=>{if(this._active(s))this.state="Schreibfehler: "+e.message;return false;});
      return s.queue;
    }
    _receive(s,type,a) {
      if(!this._active(s))return;
      if(type==="message"){
        if(a[0]===0xf9){this.protocol=a[1]+"."+a[2];if(!this.board)void this._send(s,frame(0x79));}
        if((a[0]&240)===224)s.analogIn[a[0]&15]=uint14(a,1);
        if((a[0]&240)===144)s.digitalIn[a[0]&15]=uint14(a,1);
        return;
      }
      if(a[0]===0x79){
        const info=firmwareInfo(a);
        if(!info)return;
        if(!Object.hasOwn(devices,info.name)){this.state="Unbekannte Firmware: "+info.name;return;}
        this.board=info.name;this.version=info.version;
        if(s.stage==="query"){s.stage="capabilities";void this._send(s,frame(0x6b));}
        return;
      }
      if(a[0]===0x6c&&s.stage==="capabilities"){
        let modes={};for(let i=1;i<a.length;){if(a[i]===127){s.capabilities.push(modes);modes={};i++;}else if(i+1<a.length){modes[a[i]]=a[i+1];i+=2;}else break;}
        s.stage="mapping";void this._send(s,frame(0x69));return;
      }
      if(a[0]===0x6a&&s.stage==="mapping"){s.mapping=a.slice(1);void this._initialize(s);return;}
      if(a[0]!==0x0d)return;
      if(a[1]===0x10&&s.ready&&(a.length-2)%2===0){
        const bytes=[];for(let i=2;i<a.length;i+=2)bytes.push(uint14(a,i)&255);
        s.radioMessage=new TextDecoder().decode(Uint8Array.from(bytes));
        runtime.startHats(ID+"_whenRadio");
      }
      if(a[1]===0x09&&a[2]===1&&s.soundDone)s.soundDone();
      if(a[1]===0x2a&&s.ready){
        // Devices can repeat this request until reporting has been enabled.
        if(Date.now()-(s.lastReportReply||0)>=80){
          s.lastReportReply=Date.now();void this._send(s,command(0x2a));
        }
      }
      if(a[1]===0x0a&&s.ready&&this.board){
        const next=decodeSensors(a.slice(2),this.board);
        if(next)this._updateValues(next);
      }
    }
    async _initialize(s) {
      if(!this._active(s)||s.ready||s.stage==="initializing")return;
      s.stage="initializing";clearTimeout(s.timeout);
      if(!await this._send(s,[0xff]))return;
      await pause(180);if(!this._active(s))return;
      this.values=null;this.lastSample=0;this.pixels.fill(false);this.colors.fill(0);
      // Mark the session ready before enabling reports, so an immediate sensor
      // packet or renewed report request is not discarded during startup.
      s.ready=true;s.stage="ready";this.state=devices[this.board]+" verbunden (Firmware "+this.version+")";
      if(this.board!=="calliope")await this._send(s,command(0x2a));
      await this._send(s,command(0x20,2,1));
      if(!this._active(s))return;
      this._refresh();
      s.sensorTimeout=setTimeout(async()=>{
        if(!this._active(s)||this.values)return;
        await this._send(s,command(0x2a));
        await this._send(s,command(0x20,2,1));
        if(this._active(s)&&!this.values)this.state="Firmware erkannt – warte auf Sensorwerte";
      },1800);
    }
    _updateValues(next) {
      const old=this.values;
      this.values=next;this.lastSample=Date.now();
      this.state=devices[this.board]+" verbunden (Firmware "+this.version+")";
      if(!old)return;
      for(const [button,key] of [["A","A"],["B","B"],["A+B","AB"]]){
        if(next[key]&&!old[key])runtime.startHats(ID+"_whenButton",{BUTTON:button});
      }
      for(const [pin,key] of [["P0","P0"],["P1","P1"],["P2","P2"],["P3","P3"],["Logo","logo"]]){
        if(next[key]&&!old[key])runtime.startHats(ID+"_whenTouch",{PIN:pin});
      }
      for(const direction of [...tiltDirections.map(d=>d.value),"any"]){
        if(tilted(next,direction)&&!tilted(old,direction))runtime.startHats(ID+"_whenTilted",{DIRECTION:direction});
      }
      if(next.gesture!==old.gesture&&gestures.some(g=>g.value===String(next.gesture))){
        runtime.startHats(ID+"_whenGesture",{GESTURE:String(next.gesture)});
      }
    }
    async _close(s,status) {
      if(!s||s.closing)return;
      s.closing=true;s.soundDone?.();clearTimeout(s.timeout);clearTimeout(s.sensorTimeout);
      this.values=null;this.lastSample=0;this.board="";this.version="";this.protocol="";
      this.state=status;
      if(s.reader){try{await s.reader.cancel();}catch{}try{await s.readTask;}catch{}try{s.reader.releaseLock();}catch{}}
      if(s.writer){try{await s.queue;}catch{}try{s.writer.releaseLock();}catch{}}
      try{await s.port.close();}catch{}
      if(this.session===s){this.session=null;this._refresh();}
    }
    async disconnect(){if(this.session)await this._close(this.session,"Nicht verbunden");}
    dispose(){
      if(navigator.serial)navigator.serial.removeEventListener("disconnect",this.onDisconnect);
      runtime.removeListener("PROJECT_LOADED",this.onProjectLoaded);
      void this.disconnect();
    }
    isConnected(){return Boolean(this.session?.ready&&!this.session.closing);}
    hasData(){return this.isConnected()&&this.values!==null&&Date.now()-this.lastSample<2500;}
    deviceName(){return devices[this.board]||"";}
    connectionStatus(){return this.state;}
    _value(key){return this.hasData()?(this.values[key]??""):"";}
    buttonPressed({BUTTON}){return Boolean(this._value(BUTTON==="A+B"?"AB":BUTTON));}
    touchPressed({PIN}){return Boolean(this._value(PIN==="Logo"?"logo":PIN));}
    gestureDetected({GESTURE}){return this.hasData()&&String(this.values.gesture)===text(GESTURE);}
    isTilted({DIRECTION}){return this.hasData()&&tilted(this.values,text(DIRECTION));}
    tiltAngle({DIRECTION}){return this.hasData()?(directionalTilt(this.values,text(DIRECTION))??""):"";}
    acceleration({AXIS}){return this._value(AXIS);}
    rotation({ANGLE}){return this._value(ANGLE);}
    brightness(){const v=this._value("light");return v===16383?"":v;}
    temperature(){return this._value("temperature");}
    soundLevel(){return this._value("sound");}
    heading(){return this._value("heading");}
    magneticForce({AXIS}){return this._value(AXIS==="strength"?"mstrength":"m"+AXIS);}
    _pin(s,label,mode){
      const p=/^P[0-3]$/.test(text(label))?Number(text(label).slice(1)):-1;
      return p>=0&&this._pinMenu(mode).includes("P"+p)&&s.capabilities[p]?.[mode]!==undefined?p:-1;
    }
    _pinOp(work){
      if(!this.isConnected())return Promise.resolve("");
      const s=this.session;
      const job=s.pinQueue.then(()=>this._active(s)?work(s):"");
      s.pinQueue=job.catch(()=>{});
      return job.catch(()=> "");
    }
    async _mode(s,p,mode){
      if(s.pinModes[p]===mode)return true;
      const previous=s.pinModes[p],channel=s.mapping[p],port=p>>3;
      if(previous===2&&channel<16){await this._send(s,[0xc0|channel,0]);delete s.analogIn[channel];}
      if(previous===1){s.digitalOut[port]=(s.digitalOut[port]||0)&~(1<<(p&7));}
      if(!await this._send(s,[0xf4,p,mode]))return false;
      s.pinModes[p]=mode;
      if(mode===2){delete s.analogIn[channel];await this._send(s,[0xc0|channel,1]);}
      if(mode===0){delete s.digitalIn[port];await this._send(s,[0xd0|port,1]);}
      return true;
    }
    async readAnalog({PIN}){
      const ref=await this._pinOp(async s=>{
        const p=this._pin(s,PIN,2);if(p<0||!await this._mode(s,p,2))return null;
        return {s,p,channel:s.mapping[p]};
      });
      if(!ref)return "";
      for(let i=0;i<15&&this._active(ref.s)&&ref.s.pinModes[ref.p]===2;i++){
        const v=ref.s.analogIn[ref.channel];if(v!==undefined)return v;await pause(50);
      }return "";
    }
    async readDigital({PIN}){
      const ref=await this._pinOp(async s=>{
        const p=this._pin(s,PIN,0);if(p<0||!await this._mode(s,p,0))return null;
        return {s,p,port:p>>3};
      });
      if(!ref)return false;
      for(let i=0;i<15&&this._active(ref.s)&&ref.s.pinModes[ref.p]===0;i++){
        const v=ref.s.digitalIn[ref.port];if(v!==undefined)return Boolean(v&(1<<(ref.p&7)));await pause(50);
      }return false;
    }
    writeDigital({PIN,STATE}){
      return this._pinOp(async s=>{
        const p=this._pin(s,PIN,1);if(p<0||!await this._mode(s,p,1))return;
        const port=p>>3,bit=1<<(p&7),old=s.digitalOut[port]||0;
        const mask=String(STATE)==="1"?old|bit:old&~bit;
        if(await this._send(s,[0x90|port,...split7(mask)]))s.digitalOut[port]=mask;
      });
    }
    writeAnalog({PIN,VALUE}){
      return this._pinOp(async s=>{
        const p=this._pin(s,PIN,3);if(p<0||!await this._mode(s,p,3))return;
        const max=2**Math.min(14,s.capabilities[p][3])-1;
        const v=Math.round(clamp(VALUE,0,1023)*max/1023);
        await this._send(s,[0xe0|p,...split7(v)]);
      });
    }
    _soundOp(work){
      if(!this.isConnected())return Promise.resolve();
      const s=this.session;
      const job=s.soundQueue.then(()=>this._active(s)?work(s):undefined);
      s.soundQueue=job.catch(()=>{});
      return job.catch(()=>{});
    }
    setTempo({BPM}){return this._soundOp(async s=>{
      const bpm=clamp(BPM,20,300);if(await this._send(s,command(9,3,...split7(bpm))))s.tempo=bpm;
    });}
    async _tone(s,p,hz,beat,bpm){
      const duration=60000*beat[0]/bpm;
      const started=Date.now();
      let done;
      const ack=new Promise(resolve=>{done=resolve;});
      s.soundDone=done;
      try{
        if(await this._send(s,command(9,1,p,...split7(clamp(hz,31,8000)),beat[1]))){
          let timer;try{await Promise.race([ack,new Promise(resolve=>{timer=setTimeout(resolve,duration+(this.board==="calliopemini3"?60:400));})]);}finally{clearTimeout(timer);}
          if(this._active(s))await pause(Math.max(0,duration-(Date.now()-started)));
        }
      }finally{if(s.soundDone===done)s.soundDone=null;}
    }
    playNote({PIN,NOTE,BEAT}){return this._soundOp(async s=>{
      const p=this._soundPin(s,PIN);if(p<0)return;
      const beat=beatValues.reduce((a,b)=>Math.abs(b[0]-Number(BEAT))<Math.abs(a[0]-Number(BEAT))?b:a,[1,1]);
      await this._send(s,command(9,3,...split7(s.tempo)));
      await this._tone(s,p,NOTE,beat,s.tempo);
    });}
    playTone({PIN,HZ,MS}){return this._soundOp(async s=>{
      const p=this._soundPin(s,PIN);if(p<0)return;
      const ms=clamp(MS,20,10000);
      const candidates=beatValues.map(beat=>{const bpm=clamp(60000*beat[0]/ms,20,300);return {beat,bpm,error:Math.abs(60000*beat[0]/bpm-ms)};});
      const best=candidates.reduce((a,b)=>b.error<a.error?b:a);
      await this._send(s,command(9,3,...split7(best.bpm)));
      try{await this._tone(s,p,HZ,best.beat,best.bpm);}
      finally{if(this._active(s))await this._send(s,command(9,3,...split7(s.tempo)));}
    });}
    radioEnable({STATE}){return this._act(command(16,0,String(STATE)==="1"?1:0));}
    radioChannel({CHANNEL}){return this._act(command(16,1,clamp(CHANNEL,0,83)));}
    radioSend({MESSAGE}){
      const encoder=new TextEncoder();const bytes=[];
      for(const char of text(MESSAGE)){const next=encoder.encode(char);if(bytes.length+next.length>19)break;bytes.push(...next);}
      return this._act(command(16,2,...bytes.flatMap(split7)));
    }
    radioMessage(){return this.isConnected()?this.session.radioMessage:"";}
    editPattern(){
      if(typeof document==="undefined")return;
      if(this.patternDialog?.isConnected){this.patternDialog.focus();return;}
      const d=document.createElement("dialog");this.patternDialog=d;
      d.style.cssText="border:1px solid #87999d;border-radius:12px;padding:22px;max-width:90vw;background:#f8fafb;color:#192f34;font:15px system-ui;box-shadow:0 12px 40px #0005";
      const title=document.createElement("h2");title.textContent="LED-Muster entwerfen";d.append(title);
      const state=this.pixels.slice();const grid=document.createElement("div");
      grid.style.cssText="display:grid;grid-template-columns:repeat(5,44px);gap:6px;justify-content:center;margin:16px 0";
      const field=document.createElement("input");field.readOnly=true;field.setAttribute("aria-label","Muster aus Nullen und Einsen");field.style.cssText="font:14px monospace;width:100%;box-sizing:border-box;padding:8px";
      const cells=[];
      const update=()=>{field.value=state.map(x=>x?"1":"0").join("");cells.forEach((b,i)=>{b.style.background=state[i]?"#be253b":"#dee5e7";b.style.color=state[i]?"white":"#52656a";b.textContent=state[i]?"●":"·";b.setAttribute("aria-pressed",String(state[i]));});};
      for(let i=0;i<25;i++){
        const b=document.createElement("button");b.type="button";b.style.cssText="width:44px;height:44px;border:1px solid #94a3a6;border-radius:6px;font-size:23px;cursor:pointer";
        b.setAttribute("aria-label","LED x "+(i%5)+" y "+Math.floor(i/5));b.onclick=()=>{state[i]=!state[i];update();};cells.push(b);grid.append(b);
      }
      d.append(grid,field);const hint=document.createElement("p");hint.textContent="Kopiere den Code in den Block „Zeige LED-Muster“.";d.append(hint);
      const actions=document.createElement("div");actions.style.cssText="display:flex;flex-wrap:wrap;gap:8px";
      const button=(label,fn)=>{const b=document.createElement("button");b.textContent=label;b.type="button";b.style.cssText="padding:8px 10px;cursor:pointer";b.onclick=fn;actions.append(b);};
      button("Leeren",()=>{state.fill(false);update();});
      button("Kopieren",async()=>{field.select();try{await navigator.clipboard.writeText(field.value);hint.textContent="Muster kopiert.";}catch{hint.textContent="Markierten Code mit Strg+C kopieren.";}});
      button("Am Gerät anzeigen",()=>{if(this.isConnected())void this.showPattern({PATTERN:field.value});else hint.textContent="Bitte zuerst den Mikrocontroller verbinden.";});
      button("Schließen",()=>d.close());d.append(actions);d.addEventListener("close",()=>{d.remove();this.patternDialog=null;});
      document.body.append(d);update();d.showModal();
    }
    _act(bytes){return this.isConnected()?this._send(this.session,bytes):Promise.resolve(false);}
    async showPattern({PATTERN}){
      const pattern=text(PATTERN).replace(/\s/g,"");
      if(!/^[01]{25}$/.test(pattern)){this.state="LED-Muster benötigt 25 Zeichen (0 oder 1)";return;}
      const rows=Array.from({length:5},(_,i)=>parseInt(pattern.slice(i*5,i*5+5),2));
      if(await this._act(command(5,3,...rows)))this.pixels=Array.from(pattern,c=>c==="1");
    }
    async setPixel({X,Y,STATE}){
      const x=Number(X),y=Number(Y),on=String(STATE)==="1"?1:0;
      if(!Number.isInteger(x)||!Number.isInteger(y)||x<0||x>4||y<0||y>4)return;
      if(await this._act(command(5,0,x,y,on)))this.pixels[y*5+x]=Boolean(on);
    }
    async clearMatrix(){if(await this._act(command(5,2)))this.pixels.fill(false);}
    setBrightness({VALUE}){return this._act(command(5,6,...split7(clamp(VALUE,0,255))));}
    showText({TEXT}){const message=text(TEXT).replace(/[^\x20-\x7e]/g,"?").slice(0,40)+"\0";
      return this._act(command(5,4,...Array.from(message,c=>split7(c.charCodeAt(0))).flat()));}
    stopText(){return this._act(command(5,1));}
    _rgb(value){
      if(typeof value==="string"&&/^#[0-9a-f]{6}$/i.test(value))return parseInt(value.slice(1),16);
      return (Number(value)||0)&0xffffff;
    }
    async setColor({LED,COLOR}) {
      if(!this.isConnected()||!this.board.startsWith("calliope"))return;
      const n=this._rgb(COLOR);
      if(this.board==="calliopemini3"){
        const session=this.session,candidate=this.colors.slice();
        if(LED==="all")candidate.fill(n);else if(["1","2","3"].includes(String(LED)))candidate[Number(LED)-1]=n;else return;
        // Update before awaiting so consecutive Scratch scripts preserve all channels.
        this.colors=candidate;
        await this._act(command(0x33,1,...candidate.flatMap(v=>[v&127,(v>>>7)&127,(v>>>14)&127,(v>>>21)&127])));
        if(this.session!==session)return;
      } else {
        await this._act(command(0x32,1,...[(n>>>16)&255,(n>>>8)&255,n&255,0].flatMap(split7)));
      }
    }
    clearColor(){return this.setColor({LED:"all",COLOR:0});}
  }
  Scratch.extensions.register(new FirmataExtension());
})(Scratch);
