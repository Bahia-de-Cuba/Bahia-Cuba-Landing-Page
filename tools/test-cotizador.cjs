// Ejecución aislada del cotizador: no crea reservas ni llama servicios externos.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');

// DOM mínimo para las filas extra: solo lo que usa 11-cotizador.js.
function elemento(tag){
  const el={tagName:tag,children:[],attrs:{},dataset:{},eventos:{},value:'',textContent:'',hidden:false,parent:null,
    appendChild(h){h.parent=el;el.children.push(h);if(tag==='select'&&h.tagName==='option'){el.options.push(h);if(!el.value)el.value=h.value;}return h;},
    setAttribute(k,v){el.attrs[k]=v;},
    addEventListener(n,fn){el.eventos[n]=fn;},
    querySelector(sel){const attr=sel.slice(1,-1);const buscar=n=>n.attrs[attr]!==undefined?n:n.children.map(buscar).find(Boolean);return el.children.map(buscar).find(Boolean)||null;},
    remove(){if(el.parent)el.parent.children=el.parent.children.filter(h=>h!==el);},
    focus(){},click(){el.eventos.click&&el.eventos.click();},
  };
  if(tag==='select')el.options=[];
  return el;
}
const TIPOS=[['Individual','180','1'],['Matrimonial','220','2'],['Doble','280.75','3'],['Triple','310','4'],['Familiar','350','6']];

function preparar(){
  const eventos={};
  const campos=Object.fromEntries(['cCheckin','cCheckout','cRoom','cGuests','calcTotal','calcDetalle','calcAviso'].map(id=>[id,{value:'',dataset:{},focus(){}}]));
  campos.cRoom.value='Doble';
  campos.cRoom.options=TIPOS.map(([value,precio])=>({value,textContent:value,dataset:{precio}}));
  campos.cGuests.value='2';
  campos.cExtras=elemento('div');
  campos.cAgregar=elemento('button');
  const form={addEventListener(nombre,fn){eventos[nombre]=fn;}};
  const location={href:''};
  vm.runInNewContext(readFileSync(path.join(__dirname,'../src/js/11-cotizador.js'),'utf8'),{
    $:selector=>selector==='#formCotizacion'?form:campos[selector.slice(1)],
    document:{createElement:elemento},
    window:{location},URL_RESERVAS:'https://example.invalid/reservar',
  });
  const opcion=tipo=>campos.cRoom.options.find(o=>o.value===tipo);
  const extras=()=>campos.cExtras.children.map(f=>f.children.filter(c=>c.tagName==='label').map(l=>l.children[1]));
  return {campos,location,opcion,extras,agregar:()=>campos.cAgregar.click(),enviar:()=>eventos.submit({preventDefault(){}}),recalcular:eventos.change};
}
test('rechaza cuatro huéspedes en una doble y permite tres',()=>{
  const {campos,location,enviar}=preparar();
  campos.cGuests.value='4';enviar();assert.equal(location.href,'');
  assert.match(campos.calcAviso.textContent,/supera la capacidad/);
  campos.cGuests.value='3';enviar();assert.match(location.href,/tipo=doble/);
  assert.match(location.href,/[?&]h=doble-3&/);
});
test('respeta capacidad del catálogo, céntimos y límite de fechas',()=>{
  const {campos,location,enviar,recalcular,opcion}=preparar();
  assert.equal(campos.calcTotal.textContent,'280.75');
  opcion('Doble').dataset.capacidad='2';campos.cGuests.value='3';
  enviar();assert.equal(location.href,'');
  campos.cGuests.value='2';campos.cCheckin.value='2060-01-01';campos.cCheckout.value='2062-01-01';
  recalcular();enviar();assert.equal(location.href,'');
  campos.cCheckin.value='2000-01-01';campos.cCheckout.value='2000-01-02';enviar();assert.equal(location.href,'');
});
test('suma noche a noche con precios por fechas, como la app de reservas',()=>{
  const {campos,recalcular,opcion}=preparar();
  opcion('Doble').dataset.precio='180';
  opcion('Doble').dataset.especiales=JSON.stringify([['2060-12-24','2060-12-31',250]]);
  campos.cCheckin.value='2060-12-22';campos.cCheckout.value='2060-12-26';recalcular();
  assert.equal(campos.calcTotal.textContent,'860.00');
  assert.equal(campos.calcDetalle.textContent,'2 noches × S/ 180 + 2 noches × S/ 250');
  // La noche de salida no cuenta y al cruzar de año vuelve la tarifa normal
  campos.cCheckin.value='2060-12-31';campos.cCheckout.value='2061-01-02';recalcular();
  assert.equal(campos.calcTotal.textContent,'430.00');
  campos.cCheckin.value='2060-12-23';campos.cCheckout.value='2060-12-24';recalcular();
  assert.equal(campos.calcTotal.textContent,'180.00');
  assert.equal(campos.calcDetalle.textContent,'1 noche × S/ 180');
  // Un data-especiales roto no rompe el cálculo
  opcion('Doble').dataset.especiales='{roto';recalcular();
  assert.equal(campos.calcTotal.textContent,'180.00');
});
test('varias habitaciones: suma todas y las manda en h=',()=>{
  const {campos,location,agregar,extras,enviar,recalcular}=preparar();
  campos.cRoom.value='Matrimonial';
  campos.cCheckin.value='2060-03-01';campos.cCheckout.value='2060-03-03';
  agregar();
  const [[tipo,huespedes]]=extras();
  tipo.value='Triple';huespedes.value='4';recalcular();
  assert.equal(campos.calcTotal.textContent,'1060.00');
  assert.equal(campos.calcDetalle.textContent,'2 noches · Matrimonial S/ 440 + Triple S/ 620');
  assert.equal(campos.cExtras.children[0].querySelector('[data-titulo]').textContent,'Habitación 2');
  enviar();
  assert.match(location.href,/[?&]h=matrimonial-2%2Ctriple-4&tipo=matrimonial&checkin=2060-03-01&checkout=2060-03-03$/);
});
test('capacidad por habitación y máximo de 4',()=>{
  const {campos,location,agregar,extras,enviar,recalcular}=preparar();
  campos.cRoom.value='Matrimonial';
  agregar();
  const [[tipo,huespedes]]=extras();
  tipo.value='Doble';huespedes.value='5';recalcular();
  assert.match(campos.calcAviso.textContent,/habitación 2 \(Doble\) admite hasta 3/);
  enviar();assert.equal(location.href,'');
  huespedes.value='3';recalcular();
  agregar();agregar();
  assert.equal(extras().length,3);
  assert.equal(campos.cAgregar.hidden,true);
  agregar();assert.equal(extras().length,3);
});
test('quitar una habitación la saca del total y renumera',()=>{
  const {campos,agregar,extras,recalcular}=preparar();
  campos.cRoom.value='Individual';campos.cGuests.value='1';
  campos.cCheckin.value='2060-03-01';campos.cCheckout.value='2060-03-02';
  agregar();agregar();
  extras()[1][0].value='Familiar';recalcular();
  assert.equal(campos.calcTotal.textContent,String((180+220+350).toFixed(2)));
  // Quitar la habitación 2 (Matrimonial)
  campos.cExtras.children[0].children[0].children[1].click();
  assert.equal(extras().length,1);
  assert.equal(campos.cExtras.children[0].querySelector('[data-titulo]').textContent,'Habitación 2');
  assert.equal(campos.calcTotal.textContent,String((180+350).toFixed(2)));
  assert.equal(campos.cAgregar.hidden,false);
});
