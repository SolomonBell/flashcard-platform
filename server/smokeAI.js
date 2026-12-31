// Opt-in, metered integration check. Only synthetic data, no app accounts.
const {complete} = require('./claude.js');
async function run() {
  if ((process.env.ANTHROPIC_MODEL || 'claude-haiku-5-5') !== 'claude-haiku-5-5')
    throw Error('Unexpected model');
  const example={promptFront:'What is evaporation?',expectedAnswer:'Liquid water changes to water vapor.'};
  const cases=[
    ['paraphrase',false,{...example,userAnswer:'Water turns from a liquid into a gas.'},r=>r.correct===true],
    ['incorrect',false,{...example,userAnswer:'Water freezes into ice.'},r=>r.correct===false && r.feedback.trim().length>0],
    ['notes',true,{text:'France has its capital in Paris. Italy has its capital in Rome.'},r=>{
      const pairs=r.cards.map(c=>c.front+' '+c.back);
      return pairs.some(c=>/France/i.test(c)&&/Paris/i.test(c)) &&
        pairs.some(c=>/Italy/i.test(c)&&/Rome/i.test(c));
    }]
  ];
  for(const [label,deck,input,validate] of cases) {
    const {result,usage}=await complete(deck,input);
    const ok=validate(result);
    console.log('AI test',label,ok?'PASS':'FAIL','input',usage.input_tokens,'output',usage.output_tokens,'cards',result.cards?.length || 0);
    if (!ok) throw Error('Unexpected answer');
  }
}
run().catch(e=>{console.error('AI integration check failed',e.status||'response');process.exitCode=1});
