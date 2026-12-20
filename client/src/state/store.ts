import {setupListeners} from '@reduxjs/toolkit/query';
import {configureStore} from '@reduxjs/toolkit';
import {workspaceApi} from '../services/api';
export const store=configureStore({reducer:{[workspaceApi.reducerPath]:workspaceApi.reducer},middleware:get=>get().concat(workspaceApi.middleware)});
export type RootState=ReturnType<typeof store.getState>;
export type AppDispatch=typeof store.dispatch;


setupListeners(store.dispatch);

