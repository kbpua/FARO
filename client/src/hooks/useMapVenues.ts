import {useEffect,useRef,useState} from 'react';
import {fetchMapPlaces,MapResponse,PlacesSearchParams} from '../services/api';
const empty:MapResponse={places:[],clusters:[],total:0,status:'empty'};
import {createViewportController} from '../services/viewportController';
export function useMapVenues(params:PlacesSearchParams,viewport:{bounds:string;zoom:number}|null,active:boolean) {
  const key=JSON.stringify(params);
  const [state,setState]=useState({key,data:empty,loading:false,error:false});
  const [retry,setRetry]=useState(0);
  const controller=useRef<ReturnType<typeof createViewportController>>();
  if(!controller.current)controller.current=createViewportController(fetchMapPlaces,(data,p)=>setState({key:JSON.stringify(p),data,loading:false,error:false}),()=>setState(s=>({...s,loading:false,error:true})));
  useEffect(()=>{
    if(!active||!viewport)return;
    setState(s=>({key,data:s.key===key?s.data:empty,loading:true,error:false}));
    controller.current!.schedule(params,viewport);
    return ()=>controller.current!.cancel();
  },[params,key,viewport,active,retry]);
  return {...state,data:state.key===key?state.data:empty,retry:()=>setRetry(n=>n+1)};
}
