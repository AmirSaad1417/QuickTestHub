import {StrictMode,Component,type ReactNode,type ErrorInfo} from 'react';
import {createRoot} from 'react-dom/client';
import {Provider} from 'react-redux';
import {BrowserRouter} from 'react-router-dom';
import {store} from './state/store';
import {ToastProvider} from './components/Feedback';
import App from './App';
import './index.css';
class Boundary extends Component<{children:ReactNode},{failed:boolean}>{
 state={failed:false};static getDerivedStateFromError(){return {failed:true}}componentDidCatch(error:Error,info:ErrorInfo){console.error('Frontend rendering failed',error.name,info.componentStack)}
 render(){return this.state.failed?<main className="not-found"><h1>Something went wrong</h1><p>Reload to try again. Unsaved changes may be lost.</p><button className="btn btn-primary" onClick={()=>location.reload()}>Reload application</button></main>:this.props.children}
}
const root=createRoot(document.getElementById('root')!);
if(import.meta.hot)import.meta.hot.dispose(()=>root.unmount());
root.render(<StrictMode><Boundary><Provider store={store}><BrowserRouter><ToastProvider><App/></ToastProvider></BrowserRouter></Provider></Boundary></StrictMode>);


// Dispose the previous root during development module replacement.
