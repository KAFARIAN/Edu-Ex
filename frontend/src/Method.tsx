import './hub.css';

type Country = { priority_index: number | null; data_confidence?: string };

export default function Method({ countries }: { countries: Country[] }) {
  const scored = countries.filter(c => c.priority_index !== null);
  const low = scored.filter(c => c.data_confidence === 'Low').length;
  return (
    <div className="hub method">
      <section className="panel">
        <h3>Country need score (0–100)</h3>
        <p>Each country is ranked against the others on three measures, using its latest available figure:</p>
        <ul>
          <li>Share of people with no formal education</li>
          <li>Learning-adjusted years of school (fewer years means more need)</li>
          <li>Gap between girls' and boys' enrolment (2010 onwards)</li>
        </ul>
        <p>The score is the equal average of those ranks. At least two measures are required. 66.7 and above is Critical,
          33.3 to 66.7 is Moderate, below 33.3 is Low. It is an exploratory indicator, not an official ranking.</p>
      </section>
      <section className="panel">
        <h3>Nigeria's state scores</h3>
        <p>A monotonic gradient boosting model learns the average of six gaps: children not completing, and not attending,
          primary, junior secondary and senior secondary school. A bigger gap can never lower the score. Shapley values show
          what moved each state's score. Because it learns our own rule, it is a proof of concept, not a validated predictor.</p>
        <p>As a check on the original 2021 data, its ranking of the 37 states agrees closely with Global Data Lab's years of schooling (rank
          correlation 0.96, fewer years meaning more need). The two sources may draw on some of the same surveys.</p>
        <p>For credits, a Nigerian area uses the average of Nigeria's country score and its state score. That average is a
          policy choice. Local governments use their state's figures.</p>
      </section>
      <section className="panel">
        <h3>Regions in other countries</h3>
        <p>Regions are ranked worldwide by mean years of schooling: fewer years gives a higher score from 0 to 100. Credits
          use the average of that and the country score, or the region score alone where there is no country score. This is
          one measure and a formula, not AI. Region names follow the source and may differ from official states.</p>
      </section>
      <section className="panel">
        <h3>Credits</h3>
        <p><b>Price band × quantity × need multiplier × condition</b></p>
        <ul>
          <li>Price band: Low-cost 10, Standard 20, Premium 30</li>
          <li>Need multiplier (school donations): 1 + 2 × score ÷ 100. No score means 1.</li>
          <li>Condition: Like New 100%, Good 90%, Acceptable 75%</li>
          <li>A weaker title match earns 80% on school donations</li>
          <li>Local swaps have no need bonus</li>
          <li>Donations are capped at 1,000 credits per donor per day</li>
          <li>Credits are released when the recipient confirms. They have no cash value.</li>
        </ul>
      </section>
      <section className="panel">
        <h3>Data sources and gaps</h3>
        <ul>
          <li>Country scores: the competition's education datasets (share with no formal education, learning-adjusted school years, enrolment by sex)</li>
          <li>Regions: Global Data Lab, Subnational Human Development Index, mean years of schooling (globaldatalab.org/shdi)</li>
          <li>Out-of-school figures are shown but not scored, because they are raw counts</li>
          <li>Nigeria states: 2021 Multiple Indicator Cluster Survey, National Bureau of Statistics and UNICEF. Borno covers 7 local governments only. An admin can upload newer figures; the Need scores page names the source in use.</li>
        </ul>
        {countries.length > 0 && <p>{scored.length} of {countries.length} countries and territories have a score.
          {' '}{low} of those are marked low confidence because data is missing or old.</p>}
      </section>
      <section className="panel">
        <h3>Prototype limits</h3>
        <p>Accounts use email and password, but real identities are not checked, and delivery confirmations and learning scores are not
          protected. Use sample information only.</p>
      </section>
    </div>
  );
}
