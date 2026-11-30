import { discover } from '../frontend/entities';
import assert from 'node:assert/strict';
import test from 'node:test';
import { PC_PACK, pcOnline } from '../frontend/vendor-ext/pc-monitor';
import { autoRole, deviceCard, deviceFields, type DeviceHost, type DeviceItem } from '../frontend/vendor-ext/device-cards';
import { devicesOf } from '../frontend/device-add';
import type { StateObject } from '../frontend/model';
function fixture() {
 const item: DeviceItem = {id:'pc',type:'pack:home3d.computers:pc_monitor',entity:'binary_sensor.online',pc_shutdown_trigger:'custom/poweroff',device_links:{pc_wake:'button.wake'}};
 const states: ReturnType<DeviceHost['hass']>['states'] = {
 'binary_sensor.online':{state:'off',attributes:{iobroker_id:'winctrl.0.info.connection'}},
 'sensor.command':{state:'',attributes:{iobroker_id:'winctrl.0.command',iobroker_write:true}},
 'sensor.other':{state:'',attributes:{iobroker_id:'winctrl.1.command',iobroker_write:true}},
 'button.wake':{state:'unknown',attributes:{iobroker_id:'alias.0.Keller.WakePC.SET',iobroker_write:true}},
 };
 const calls: unknown[]=[];
 const host: DeviceHost={hass:()=>({states}),building:()=>({floors:[{id:'eg',furniture:[item]}]}),language:()=> 'de',callService:async(...args)=>{calls.push(args);}};
 return {item,states,calls,host};
}
test('monitor has a screen and stand; offline is reported as unreachable, not proof that the PC is off',()=>{
 assert.ok(PC_PACK.items[0].parts.some(p=>'screen' in p));
 assert.equal(pcOnline('unavailable'),null);
 const f=fixture();
 assert.equal(deviceCard(f.host,'eg',f.item)!.live,'Nicht erreichbar');
 assert.ok(deviceFields(f.host,f.item).some(v=>(v as {kind:string}).kind==='lines'));
 assert.equal(autoRole(f.host.hass(),f.item,'pc_command'),'sensor.command');
 delete f.states['sensor.command'];
 assert.equal(autoRole(f.host.hass(),f.item,'pc_command'),null);
});
test('WOL works while the PC is unreachable; shutdown requires online, configured trigger, write permission and confirmation',()=>{
 const f=fixture();
 type Button={title:string;onTap:()=>void};
 const buttons=()=>deviceCard(f.host,'eg',f.item)!.buttons as Button[];
 assert.equal(f.calls.length,0);
 assert.match(buttons()[0].title,/Wake-on-LAN/);
 buttons()[0].onTap();
 assert.deepEqual(f.calls,[['button','press',{entity_id:'button.wake'}]]);
 f.states['binary_sensor.online']!.state='on';
 const original=Object.getOwnPropertyDescriptor(globalThis,'window');
 try {
 Object.defineProperty(globalThis,'window',{configurable:true,value:{confirm:()=>false}});
 buttons()[0].onTap();assert.equal(f.calls.length,1);
 Object.defineProperty(globalThis,'window',{configurable:true,value:{confirm:()=>true}});
 buttons()[0].onTap();
 assert.deepEqual(f.calls[1],['sensor','set_value',{entity_id:'sensor.command',value:'custom/poweroff'}]);
 f.item.pc_shutdown_trigger='';assert.equal(buttons().length,0);
 f.item.pc_shutdown_trigger='custom/poweroff';f.states['sensor.command']!.attributes.iobroker_write=false;assert.equal(buttons().length,0);
 } finally {if(original)Object.defineProperty(globalThis,'window',original);else Reflect.deleteProperty(globalThis,'window');}
});
test('connecting WinCtrl only adds its own connection and command datapoints',async()=>{
 const objects:Record<string,StateObject>={};
 for(const id of ['winctrl.0.info.connection','winctrl.0.command','winctrl.1.command'])objects[id]={_id:id,type:'state',common:{name:id,type:id.endsWith('connection')?'boolean':'string',role:id.endsWith('connection')?'indicator.connected':'text',read:true,write:id.endsWith('command')}};
 const io={getObjects:async(ids:string[])=>Object.fromEntries(ids.filter(id=>objects[id]).map(id=>[id,objects[id]])),statesUnder:async(prefix:string)=>Object.fromEntries(Object.entries(objects).filter(([id])=>id.startsWith(prefix+'.'))),rooms:async()=>({})};
 const result=await devicesOf(io,['winctrl.0.info.connection'],new Map());
 assert.deepEqual(result.added.map(m=>m.state).sort(),['winctrl.0.command','winctrl.0.info.connection']);
});

test('a write-only WOL alias remains selectable and writes true through the normal mapping',()=>{
 const id='alias.0.Keller.WakePC.SET';
 const mappings=discover({[id]:{_id:id,type:'state',common:{type:'boolean',role:'button',read:false,write:true,name:'WakePC'}}});
 assert.equal(mappings.length,1);
 assert.deepEqual(mappings[0].actions?.turn_on,[{id,value:true}]);
});
