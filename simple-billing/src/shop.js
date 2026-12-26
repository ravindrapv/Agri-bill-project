import { createContext, use } from 'react';

export const ShopContext = createContext(null);
export const useShop = () => use(ShopContext);
