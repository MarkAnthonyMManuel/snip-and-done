import Head from 'next/head';
import '../styles/globals.css';

export default function MyApp({ Component, pageProps }) {
    return (
        <>
            <Head>
                <meta name="viewport" content="width=device-width, initial-scale=1" />
                <meta name="description" content="Snip & Done: reusable canned responses with placeholders." />
                <meta name="robots" content="noindex, nofollow" />
                <title>Snip & Done</title>
            </Head>
            <Component {...pageProps} />
        </>
    );
}
