/** Money is stored as integer paise; display as the prototype did: "₹ 8,999". */
export const formatMoney = (paise: number): string => "₹ " + Math.round(paise / 100).toLocaleString("en-IN");