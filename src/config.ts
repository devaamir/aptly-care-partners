// App configuration. Change the API base URL here, not in the service code.
//
// Servers:
//   prod:             'https://api.aptly.care/api'
//   dev:              'https://aptly-server.onrender.com/api'
//   android emulator: 'http://10.0.2.2:8000/api'
//   ios simulator:    'http://localhost:8000/api'
import { Platform } from 'react-native';

const PROD_URL = 'https://api.aptly.care/api';

// Debug builds talk to the server running on this computer (the Android
// emulator reaches it at 10.0.2.2, the iOS simulator at localhost).
const LOCAL_URL =
  Platform.OS === 'android'
    ? 'http://10.0.2.2:8000/api'
    : 'http://localhost:8000/api';

// Release builds always use production, so a store build can never point
// at a local server by mistake.
export const API_BASE_URL = __DEV__ ? LOCAL_URL : PROD_URL;
