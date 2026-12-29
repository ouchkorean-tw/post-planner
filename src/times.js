// 預設發文時間。YouTube 依星期和長短片排，其他一律 20:00。
import { weekday } from './dates.js';
export const TIME = '20:00';
// weekday()：星期一是 0
const YT = { 1: { YL: '15:00', YS: '19:00' }, 4: { YL: '12:00', YS: '16:00' }, 6: { YL: '10:00', YS: '17:00' } };
export const timeFor = (platform, date) => (date && YT[weekday(date)]?.[platform]) || TIME;
