import React, { useState } from 'react';
import { View, Text, StyleSheet, StyleProp, ViewStyle, ImageStyle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image as ExpoImage } from 'expo-image';
import { miniaturaFoto } from '@/lib/miniatura';

// La foto de alguien, con un respaldo digno cuando no la ha subido.
//
// POR QUE EXISTE
// La foto de perfil no es obligatoria al registrarse, a proposito: pedirla de
// entrada espanta gente. El resultado es que una buena parte de los perfiles
// no tiene foto, y hasta ahora esos salian como un circulo gris con una
// inicial o un emoji de muneco. Se veia como un error de la app, no como una
// decision.
//
// Ahora sale el personaje de Nospi segun el genero. Es el mismo que ya se usa
// en Instagram, asi que la gente lo reconoce, y un perfil sin foto deja de
// parecer un perfil roto.
//
// Para "no binario" NO se escoge ninguno de los dos a dedo: se muestra la
// inicial. Asignarle un personaje con genero a alguien que dijo que no se
// identifica con ninguno seria justo lo contrario de lo que pidio.

const AVATAR_MUJER = require('@/assets/images/avatares/avatar-nospi-mujer.png');
const AVATAR_HOMBRE = require('@/assets/images/avatares/avatar-nospi-hombre.png');

export function avatarPorGenero(gender?: string | null) {
  const g = (gender || '').trim().toLowerCase();
  if (g === 'mujer') return AVATAR_MUJER;
  if (g === 'hombre') return AVATAR_HOMBRE;
  return null;
}

/**
 * Para pintar una foto de perfil CHIQUITA: pide la copia pequena y, si falla,
 * la original; si tambien falla, devuelve null para que se pinte el respaldo.
 * Ver lib/miniatura.ts para el por que.
 *
 * El estado se guarda junto con la URL a la que pertenece: si el componente se
 * reusa para otra persona (pasa en las listas), arranca de nuevo por la copia
 * pequena en vez de heredar el fallo de la anterior.
 */
export function useFotoLiviana(url?: string | null) {
  const mini = miniaturaFoto(url);
  const [estado, setEstado] = useState<{ url: string | null; nivel: number }>({ url: null, nivel: 0 });
  const nivel = estado.url === (url ?? null) ? estado.nivel : 0;
  let uri: string | null = null;
  if (url) {
    if (nivel === 0) uri = mini;
    else if (nivel === 1 && mini !== url) uri = url;
  }
  const alFallar = () =>
    setEstado({ url: url ?? null, nivel: nivel === 0 && mini !== url ? 1 : 2 });
  return { uri, alFallar };
}

/** Una foto de perfil chiquita, con la copia pequena. `respaldo` sale si no hay foto. */
export function FotoLiviana({
  url,
  style,
  respaldo = null,
  transition = 0,
}: {
  url?: string | null;
  style?: StyleProp<ImageStyle>;
  respaldo?: React.ReactNode;
  transition?: number;
}) {
  const { uri, alFallar } = useFotoLiviana(url);
  if (!uri) return <>{respaldo}</>;
  return (
    <ExpoImage
      source={{ uri }}
      style={style}
      cachePolicy="memory-disk"
      transition={transition}
      contentFit="cover"
      onError={alFallar}
    />
  );
}

export function AvatarNospi({
  url,
  gender,
  nombre,
  size = 44,
  radio,
  style,
  transition = 120,
}: {
  url?: string | null;
  gender?: string | null;
  nombre?: string | null;
  size?: number;
  /** Por defecto es un circulo. Se pasa otro valor para esquinas menos redondas. */
  radio?: number;
  style?: StyleProp<ViewStyle & ImageStyle>;
  transition?: number;
}) {
  const borderRadius = radio ?? size / 2;
  const base = { width: size, height: size, borderRadius };
  // La copia pequena, no la original: aqui la foto nunca pasa de 120 puntos.
  // Si ni la copia ni la original cargan, sigue de largo al personaje de
  // Nospi en vez de dejar un circulo vacio.
  const { uri, alFallar } = useFotoLiviana(url);

  if (uri) {
    return (
      <ExpoImage
        source={{ uri }}
        style={[base, style]}
        cachePolicy="memory-disk"
        transition={transition}
        contentFit="cover"
        onError={alFallar}
      />
    );
  }

  const porDefecto = avatarPorGenero(gender);
  if (porDefecto) {
    return (
      // contentFit "contain" y no "cover": el avatar es un dibujo, no una foto.
      // Con "cover" el recorte circular le comia los bracitos y la base del
      // cuerpo. Asi cabe entero y lo que toca el borde del circulo es el fondo
      // rosado, que es del mismo color del dibujo y no se nota.
      <ExpoImage
        source={porDefecto}
        style={[base, estilos.fondoAvatar, style]}
        cachePolicy="memory-disk"
        transition={0}
        contentFit="contain"
      />
    );
  }

  // Ultimo recurso. Si hay nombre se usa su inicial, que al menos distingue a
  // una persona de otra. Si no hay NADA -- pasa cuando la pantalla todavia no
  // cargo a esa persona, o cuando el chat aun no esta abierto y el servidor no
  // manda el nombre -- va una silueta en los colores de Nospi.
  //
  // Antes aqui salia un signo de interrogacion: se leia como "algo fallo", y
  // la gente preguntaba por que su perfil aparecia roto.
  const inicial = (nombre || '').trim().charAt(0).toUpperCase();
  return (
    <View style={[base, estilos.inicialCaja, style]}>
      {inicial ? (
        <Text style={[estilos.inicialTexto, { fontSize: Math.max(12, size * 0.4) }]}>{inicial}</Text>
      ) : (
        <Ionicons name="person" size={Math.max(12, size * 0.5)} color="#880E4F" />
      )}
    </View>
  );
}

const estilos = StyleSheet.create({
  // El mismo rosa palido que trae el fondo de los dos dibujos.
  fondoAvatar: { backgroundColor: '#FCE4EC' },
  inicialCaja: { backgroundColor: '#F8BBD9', alignItems: 'center', justifyContent: 'center' },
  inicialTexto: { color: '#880E4F', fontWeight: '700' },
});
