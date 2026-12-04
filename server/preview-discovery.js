// Explicit, isolated UI verification harness. Never used by the production server.
const express = require('express');
const path = require('path');
const { createApp } = require('./server');
const { applyFilters } = require('./discovery');
const names = ['Commons photo test venue', 'No photo test venue', 'Broken photo test venue'];
const venues = names.map((name,i) => ({ id:`osm:node/${i+1}`, provider:'osm', providerId:`node/${i+1}`, verification:'live', source:'OpenStreetMap', name, address:'Controlled UI fixture, Ortigas', lat:14.5844+i*0.001, lng:121.0568+i*0.001, rating:null,totalRatings:null,priceLevel:null,openNow:null,category:i===2?'restaurant':'cafe',types:['cafe'],distance:i*150,tags:{} }));
const app=createApp({ discover:async params => {
  if (params.keyword === 'outage') return {status:'failed',results:[],providers:[],error:'Controlled outage'};
  const results=params.keyword === 'empty' ? [] : applyFilters(venues,params);
  return { status:results.length?'results':'empty',results,providers:['osm'],updatedAt:new Date().toISOString() };
}, osmDetails:async id => ({...venues.find(p=>p.providerId===id),photos:[],reviews:[],openingHours:null}), image:async place => {
  await new Promise(resolve=>setTimeout(resolve,4000));
  return place.providerId==='node/2' ? {imageUrl:null,imageSource:null} : {imageUrl:place.providerId==='node/3'?'/broken.jpg':'/test-photo.svg', imageSource:'Wikimedia',photoCredit:{title:'Controlled test image',author:'FARO test fixture',credit:'Synthetic test response; not a real venue photo',attribution:'',license:'CC0 1.0',licenseUrl:'https://creativecommons.org/publicdomain/zero/1.0/',sourceUrl:'https://commons.wikimedia.org/',changes:'Resized; not cropped'}};
} });
app.get('/test-photo.svg',(_req,res)=>res.type('svg').send('<svg xmlns="http://www.w3.org/2000/svg" width="480" height="320"><rect width="480" height="320" fill="#ddd4c8"/><text x="40" y="160" fill="#555" font-size="28">Controlled photo test</text></svg>'));
app.use(express.static(path.join(__dirname,'../client/dist')));
app.listen(5056,'127.0.0.1',()=>console.log('Controlled UI checks only: http://127.0.0.1:5056'));

