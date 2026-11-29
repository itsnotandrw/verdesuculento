import type { CSSProperties, ElementType } from 'react';

interface BlurTextProps {
  text: string;
  as?: ElementType;
  className?: string;
  style?: CSSProperties;
  delay?: number;
  emphasizeLast?: number;
  emphasizeStyle?: CSSProperties;
  breakBeforeLast?: number;
}

// Inspirado en el BlurText de react-bits (reactbits.dev), reescrito a mano
// para soportar lo que los títulos de este sitio ya usan: una porción final
// resaltada en el color de acento (equivalente al <em> que tenían) y un
// salto de línea manual — cosas que el componente original no contempla.
// La entrada es solo CSS (.blur-word): al terminar no queda ningún filtro aplicado
// (en celular eso hacía parpadear el título) y se ve sin esperar a JavaScript.
export default function BlurText({
  text,
  as: Tag = 'h1',
  className = '',
  style,
  delay = 90,
  emphasizeLast = 0,
  emphasizeStyle = { color: 'var(--accent)' },
  breakBeforeLast = 0,
}: BlurTextProps) {
  const words = text.split(' ');

  return (
    <Tag className={className} style={{ display: 'flex', flexWrap: 'wrap', ...style }}>
      {words.map((word, i) => {
        const isEmphasized = emphasizeLast > 0 && i >= words.length - emphasizeLast;
        const isBreakPoint = breakBeforeLast > 0 && i === words.length - breakBeforeLast;
        return (
          <span key={i} style={{ display: 'contents' }}>
            {isBreakPoint && <span style={{ flexBasis: '100%', height: 0 }} aria-hidden="true" />}
            <span className="blur-word" style={{ animationDelay: `${i * delay}ms`, ...(isEmphasized ? emphasizeStyle : undefined) }}>
              {word}
              {i < words.length - 1 ? ' ' : ''}
            </span>
          </span>
        );
      })}
    </Tag>
  );
}
