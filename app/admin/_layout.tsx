import { Stack } from 'expo-router';
import { Platform } from 'react-native';
import React from 'react';

// En web estas paginas traen el menu lateral del admin (AdminShell), asi que
// no llevan el encabezado del Stack; en la app nativa si, con flecha de volver.
const conEncabezado = Platform.OS !== 'web';

export default function AdminLayout() {
    return React.createElement(
          Stack,
      { screenOptions: { headerShown: false } },
          React.createElement(Stack.Screen, { name: 'index', options: { headerShown: false } }),
                      React.createElement(Stack.Screen, { name: 'promo-codes', options: { headerShown: conEncabezado, title: 'Códigos promocionales' } }),
                    React.createElement(Stack.Screen, { name: 'stats', options: { headerShown: conEncabezado, title: 'Estadísticas' } }),
                    React.createElement(Stack.Screen, { name: 'no-shows', options: { headerShown: conEncabezado, title: 'No-shows / Faltas' } }),
                    React.createElement(Stack.Screen, { name: 'origen', options: { headerShown: conEncabezado, title: 'Origen de registros' } })
                );
}
